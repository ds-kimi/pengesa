import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkSinkCall } from '../../../packages/core/src/replay/sink.ts';
import { normalizeRequest } from '../../../packages/core/src/request/normalize.ts';
import { pathSegments } from '../../../packages/core/src/request/parts/segments.ts';
import { loadCorpus } from '../../../tests/support/corpus.ts';
import { judge } from '../../lib/check/judge.ts';

const cases = loadCorpus().flatMap((entry) =>
  entry.sink?.kind === 'sql' ? [{ entry, sink: entry.sink }] : [],
);

test('the live check and the package say the same of every recorded query', () => {
  assert.ok(cases.length >= 80, `only ${cases.length} queries in the corpus`);
  for (const { entry, sink } of cases) {
    const request = normalizeRequest(entry.request);
    const values = [...request.values, ...pathSegments(request.rawPath)];
    const { dialect, backslashEscapes } = sink;
    const reason = judge(sink.argument, values, { dialect, backslashEscapes });
    assert.equal(reason, checkSinkCall(sink, request), entry.id);
    assert.equal(reason ? 'block' : 'allow', entry.expect.sink, entry.id);
  }
});
