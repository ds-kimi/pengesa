import {
  type Finding,
  MAX_CANDIDATES,
  MAX_FIELDS,
  MAX_HEAD_FIELDS,
  SINK_RULES,
} from '@pengesa/core';
import { isIncomplete } from '../context/candidates.ts';
import type { RequestContext } from '../context/context.ts';
import type { Looked } from '../context/past/compare.ts';
import type { Runtime } from '../runtime/runtime.ts';
import { reportSinkMatch } from './report.ts';

const keptOf = (source: string) =>
  source === 'query' || source === 'cookie' ? MAX_HEAD_FIELDS : MAX_FIELDS;

/** The request itself; for a job, the one it was started from. */
const partOf = (context: RequestContext) => context.inheritedPart ?? context.cache?.base;

/** The part of the request nearest to its limit, and how many values it has. */
function fullest(context: RequestContext): [source: string, count: number] {
  const counts = new Map<string, number>();
  for (const { source } of partOf(context)?.values ?? [])
    counts.set(source, (counts.get(source) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] / keptOf(b[0]) - a[1] / keptOf(a[0]))[0] ?? ['request', 0];
}

/** Which limit was met, and what raises it. Never a value of the request. */
function limitMet(runtime: Runtime, context: RequestContext, looked: Looked): string {
  const base = partOf(context);
  if (base?.messages.length && base.truncated) return 'a WebSocket message could not be read whole';
  if (base?.request.bodyTruncated || base?.truncated)
    return `the body is longer than the ${runtime.config.maxBodyBytes} bytes read (option body.maxBytes)`;
  if (base?.unread) return 'the body is in an encoding that could not be read';
  if (context.behind)
    return 'its body arrives in more pieces than can be read one after the other (a fixed limit)';
  if (looked === 'some')
    return 'it has more values than could be compared in the time there is (a fixed limit)';
  const [source, count] = fullest(context);
  if (count >= keptOf(source))
    return `${count} values in the ${source}, where ${keptOf(source)} are kept (a fixed limit)`;
  if (base && base.candidates.length >= MAX_CANDIDATES)
    return `its values have more than the ${MAX_CANDIDATES} forms kept (a fixed limit)`;
  if (context.storedFull)
    return `one untrusted() call was given more than ${MAX_FIELDS} texts (a fixed limit)`;
  return `${base?.request.values.length ?? 0} values in all, where ${MAX_FIELDS} are kept for each part (a fixed limit)`;
}

/**
 * Reports, once per request, a dangerous call made while part of the
 * request was out of sight. The call was compared with what was captured,
 * as far as `looked` says, and nothing matched; the rest was not compared.
 * `what` says which call, for the event: "a query ran (pg)".
 */
export function reportUntracked(
  runtime: Runtime,
  context: RequestContext,
  what: string,
  looked: Looked,
): Finding | undefined {
  // A refusal is given again, or a second try would go through.
  if (context.untrackedReported) return context.untrackedReported.refused;
  if (looked === 'all' && !isIncomplete(context)) return undefined;
  const refused = reportSinkMatch(runtime, context, SINK_RULES.untracked, {
    reason: `${what} for a request with more input than is tracked: ${limitMet(runtime, context, looked)}`,
    source: 'body',
    key: '',
    value: '',
  });
  context.untrackedReported = { refused };
  return refused;
}
