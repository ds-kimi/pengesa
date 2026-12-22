import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import holes from '../../content/blog/agents-wrote-the-detectors/holes.json' with { type: 'json' };
import { readBoth } from '../../content/blog/name-or-attack/read.ts';
import {
  type Change,
  type ChangeName,
  changes,
} from '../../content/blog/what-pengesa-misses/changes.ts';
import { answer } from '../../lib/check/answer.ts';

const read = (path: string) => readFileSync(path, 'utf8');

test('the attacks of the article are those of the clinic, with the results that were measured', () => {
  const key = JSON.parse(read('../tests/forge/keys/clinic.json')) as { id: string; hole: string }[];
  assert.deepEqual(
    holes.map(({ id, hole }) => ({ id, hole })),
    key.map(({ id, hole }) => ({ id, hole })),
  );
  const results = read('../docs/forge-results.md');
  assert.match(results, /6 of 10 planted attacks were stopped/);
  assert.equal(holes.filter(({ result }) => result === 'stopped').length, 6);
  for (const { id, result } of holes) {
    if (result !== 'stopped') assert.ok(results.includes(`\`${id}\``), id);
  }
});

for (const [name, change] of Object.entries(changes) as [ChangeName, Change][]) {
  test(`the gap of the article: ${name}`, () => {
    const written = change.write(change.sends);
    const sent = change.before ? '' : change.sends;
    const result = answer(written, { way: change.way, dialect: 'postgres' }, sent);
    assert.equal(result.reported, name === 'nothing');
    assert.match(result.headline, name === 'nothing' ? /became code/ : /misses it/);
  });
}

test('a name is one token of fourteen, and the filter refuses it', () => {
  const { threads, found, reported } = readBoth("O'Brien", true);
  assert.deepEqual([found, reported, threads.length], ["'", false, 14]);
  assert.equal(threads.filter(({ own }) => own).length, 1);
  assert.equal(readBoth("O'Brien", false).reported, true);
  assert.equal(readBoth("' OR 1=1 --", false).reported, true);
});

test('the numbers of the articles are in the documents', () => {
  const documents = ['benchmarks', 'forge-results', 'bypass-log'].map((name) =>
    read(`../docs/${name}.md`),
  );
  for (const slug of ['agents-wrote-the-detectors', 'name-or-attack', 'what-pengesa-misses']) {
    const folder = `content/blog/${slug}`;
    const chart = ['stopped', 'tokens'].map((name) => `${folder}/${name}.json`).filter(existsSync);
    const text = [`${folder}/index.mdx`, ...chart].map(read).join('\n');
    for (const [number] of text.matchAll(/\d+,\d{3}|\d+\.\d{2}(?= US| dollars)/g)) {
      // Rounded, and the sum of 290, 619 and 277.
      if (['43,000', '1,186'].includes(number)) continue;
      assert.ok(
        documents.some((document) => document.includes(number)),
        `${slug}: ${number}`,
      );
    }
  }
});
