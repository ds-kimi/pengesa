import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Feature } from '../../scripts/features/list.ts';
import { featureList, featuresMarkdown } from '../lib/features/list.ts';
import { versionTags } from '../lib/history/git.ts';

const all: Feature[] = JSON.parse(readFileSync('../docs/features.json', 'utf8'));

test('the page has every released feature, and none of the next version', () => {
  for (const { name, since } of all) {
    assert.equal(featureList().includes(`**[${name}](`), since !== 'next', name);
  }
  assert.doesNotMatch(featuresMarkdown(), /\]\((?!https:\/\/)/);
});

test('a feature came in a version that has a tag, or in the one being released', () => {
  const { version } = JSON.parse(readFileSync('../packages/pengesa/package.json', 'utf8'));
  const known = ['next', version, ...versionTags().map((tag) => tag.slice(1))];
  for (const { name, since } of all) assert.ok(known.includes(since), `${name}: ${since}`);
});
