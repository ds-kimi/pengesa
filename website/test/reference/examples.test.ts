import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkSinkCall } from '../../../packages/core/src/replay/sink.ts';
import { normalizeRequest } from '../../../packages/core/src/request/normalize.ts';
import { engineWith, isReported } from '../support/ask.ts';
import { corpusCases, showCase } from '../support/cases.ts';
import { configExamples, type Example, examples } from '../support/examples.ts';

/** Replays a recorded request, and says whether the rule of the page reports it. */
async function replayed({ rule, id, text }: Example): Promise<boolean> {
  const recorded = corpusCases.get(id);
  assert.ok(recorded, `${id} is not in the corpus`);
  const atCall = rule.endsWith('.sink');
  assert.equal(text, showCase(recorded, atCall), 'the text is not the recorded request');
  if (atCall) {
    assert.ok(recorded.sink);
    return checkSinkCall(recorded.sink, normalizeRequest(recorded.request)) !== undefined;
  }
  const { findings } = await engineWith({}).inspect(recorded.request);
  return findings.some(({ ruleId }) => ruleId === rule);
}

for (const example of examples) {
  const { file, rule, id, answer, text, config } = example;
  test(`${file}: ${rule} gives the stated answer to ${id} (${answer})`, async () => {
    const own = id === rule;
    const reported = own ? await isReported(rule, text, config) : await replayed(example);
    assert.equal(reported ? 'reported' : 'allowed', answer);
  });
}

for (const { file, text, config } of configExamples) {
  test(`${file}: pengesa accepts ${text.trim().split('\n').join(' ')}`, () => {
    assert.ok(engineWith(config));
  });
}

test('the examples are found', () => {
  assert.ok(examples.length > 60, `${examples.length} examples`);
  assert.ok(configExamples.length > 30, `${configExamples.length} configurations`);
  assert.throws(() => engineWith({ rules: { 'sqli.sink': 'refuse' as 'block' } }));
});
