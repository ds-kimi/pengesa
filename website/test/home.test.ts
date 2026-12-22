import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { FIGURES } from '../../scripts/features/marks/figures.ts';
import { agentPrompt, detector, measures, proof } from '../content/home.ts';
import { measured } from '../lib/figures.ts';

const root = join(import.meta.dirname, '..', '..');
const known = new Set(Object.keys(FIGURES).map(measured));
const read = (path: string) => readFileSync(join(root, path), 'utf8');

for (const { question, answer, source, proof: words } of measures) {
  test(`shown by ${source}: ${question}`, () => {
    const text = read(source);
    for (const quote of words) assert.ok(text.includes(quote), quote);
    // A long number is read from where it is measured, or has to be in the quotes.
    for (const figure of answer.match(/\d[\d,.]*\d{2}/g) ?? []) {
      assert.ok(known.has(figure) || words.some((quote) => quote.includes(figure)), figure);
    }
  });
}

test('the detector and its proof are the ones of the documentation', () => {
  assert.ok(read('docs/guides/forge.md').includes(detector));
  assert.ok(read('README.md').includes(proof));
});

test('the prompt names a skill and commands that exist', () => {
  const skill = agentPrompt.match(/the ([a-z-]+) skill/)?.[1] ?? '';
  assert.ok(read('docs/guides/skills.md').includes(`\`${skill}\``));
  for (const [, command] of agentPrompt.matchAll(/npx pengesa (\w+)/g)) {
    assert.ok(read('docs/reference/cli.md').includes(`## ${command}`), command);
  }
  assert.ok(existsSync(join(root, 'docs/limits.md')));
});
