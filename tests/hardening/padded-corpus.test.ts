import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import {
  type Candidate,
  type CorpusCase,
  detectArgumentInjection,
  detectCodeInjection,
  detectPathTraversal,
  detectShellInjection,
  detectSqlInjection,
  detectSsrf,
  normalizeRequest,
  pathSegments,
  type SinkCall,
} from '../../packages/core/src/index.ts';
import type { RequestContext } from '../../packages/node/src/context/context.ts';
import { type Argument, compare } from '../../packages/node/src/context/past/compare.ts';
import { loadCorpus } from '../support/corpus.ts';

// Every attack the corpus says is blocked at a sink, its values sent again in
// a JSON body behind thousands of numbers: the verdict must be the same.

// Time is another limit, with a test of its own: a busy machine must not reach it here.
beforeAll(() => void vi.spyOn(performance, 'now').mockReturnValue(1));
afterAll(() => void vi.restoreAllMocks());

type Check = [Argument, (candidates: readonly Candidate[]) => unknown];

/** The argument of a call and its detector, for the sinks that look for values in it. */
function checkOf(call: SinkCall): Check | undefined {
  switch (call.kind) {
    case 'sql':
      return [
        { text: call.argument, how: 'written' },
        (all) => detectSqlInjection(call.argument, all, call),
      ];
    case 'shell':
      return [
        { text: call.argument, how: 'written' },
        (all) => detectShellInjection(call.argument, all),
      ];
    case 'argv':
      return [
        { text: call.argument.join('\n'), how: 'written' },
        (all) => detectArgumentInjection(call.argument, all),
      ];
    case 'code':
      return [
        { text: call.argument, how: 'written' },
        (all) => detectCodeInjection(call.argument, all),
      ];
    case 'path':
      return [
        { text: call.argument, how: 'names' },
        (all) => detectPathTraversal(call.argument, all),
      ];
    case 'outbound':
      return [{ text: call.argument.host, how: 'host' }, (all) => detectSsrf(call.argument, all)];
    default:
      return undefined;
  }
}

/** The values of a case as the fields of a JSON body, after `padding` numbers. */
function contextOf({ request }: CorpusCase, padding: number): RequestContext {
  const read = normalizeRequest(request);
  const values = [...read.values, ...pathSegments(read.rawPath)].filter(
    ({ source, key }) => source !== 'header' || !/^(?:host|user-agent|content-type)$/.test(key),
  );
  const fields = Object.fromEntries(values.map(({ value }, i) => [`f${i}`, value]));
  const pad = Array.from({ length: padding }, (_, i) => i * 7 + 100_000);
  const body = Buffer.from(JSON.stringify(padding ? { pad, ...fields } : fields));
  const head = { method: 'POST', url: '/', headers: { 'content-type': 'application/json' } };
  return { head, res: undefined, body: { chunks: [body], bytes: body.length, truncated: false } };
}

const cases = loadCorpus().filter(({ label, sink, expect: { sink: verdict } }) => {
  return label === 'attack' && sink && verdict === 'block' && checkOf(sink);
});
const of = (kind: string) => cases.filter(({ sink }) => sink?.kind === kind);

/** The ids of the cases found in a body of their own and not behind the padding. */
function lostBehind(list: readonly CorpusCase[], padding: number): string[] {
  const isFound = (entry: CorpusCase, count: number) => {
    const [argument, detect] = checkOf(entry.sink as SinkCall) as Check;
    return Boolean(compare(contextOf(entry, count), argument, detect).found);
  };
  return list.filter((one) => isFound(one, 0) && !isFound(one, padding)).map(({ id }) => id);
}

it('has enough cases', () => {
  expect(of('sql').length).toBeGreaterThanOrEqual(60);
  expect(of('shell').length + of('path').length).toBeGreaterThanOrEqual(100);
});

it.each(['sql', 'shell', 'argv', 'path', 'code', 'outbound'])(
  'finds every blocked case behind 1,000 values: %s',
  (kind) => expect(lostBehind(of(kind), 1_000)).toEqual([]),
);

it('finds every blocked query behind 10,000 values', () => {
  expect(lostBehind(of('sql'), 10_000)).toEqual([]);
}, 30_000);

it('finds a sample of all of them behind 90,000 values', () => {
  expect(
    lostBehind(
      cases.filter((_, i) => i % 15 === 0),
      90_000,
    ),
  ).toEqual([]);
}, 30_000);
