import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readAuthors } from '../lib/blog/authors.ts';
import { peopleOf, readPeople } from '../lib/history/people.ts';
import { changelogMarkdown, readReleases } from '../lib/history/releases.ts';

const kimi = { github: 'ds-kimi', name: 'Kimi Kuc', about: 'Makes pengesa.' };
const ada = { github: 'ada', name: 'Ada', about: 'Writes.' };

test('people are named, never with an e-mail address', () => {
  const log = [
    'Kimi\x00123+ds-kimi@users.noreply.github.com',
    'Sam Doe\x00sam@example.com',
    'Kimi\x00ds-kimi@users.noreply.github.com',
    'dependabot[bot]\x0049699333+dependabot[bot]@users.noreply.github.com',
    'lee@example.com\x00lee@example.com',
  ].join('\n');
  assert.deepEqual(peopleOf(log, [kimi, ada], new Set(['ada'])), [
    { name: 'Kimi Kuc', github: 'ds-kimi' },
    { name: 'Sam Doe' },
    { name: 'Ada', github: 'ada' },
  ]);
  assert.doesNotMatch(JSON.stringify(readPeople(readAuthors(), new Set())), /@/);
});

test('each released version has its day and its notes', () => {
  const releases = readReleases();
  assert.deepEqual(releases.map(({ version }) => version).slice(-3), ['0.4.0', '0.3.0', '0.2.0']);
  for (const { date, notes } of releases) {
    assert.match(date, /^\d{4}-\d\d-\d\d$/);
    assert.ok(notes.length > 50);
  }
  assert.doesNotMatch(changelogMarkdown(releases), /@\S+\.\w|Co-Authored/i);
});
