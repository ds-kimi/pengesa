import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Feature } from '../../scripts/features/list.ts';
import { featureList, featuresMarkdown } from '../lib/features/list.ts';
import { releasedFeatures } from '../lib/features/read.ts';
import { versionTags } from '../lib/history/git.ts';

const all: Feature[] = JSON.parse(readFileSync('../docs/features.json', 'utf8'));

test('the page has every released feature, and none of the next version', () => {
  const page = featureList();
  for (const { name } of releasedFeatures()) assert.ok(page.includes(`**[${name}](`), name);
  for (const { name, since } of all) {
    if (since === 'next') assert.ok(!page.includes(`**[${name}](`), name);
  }
  assert.doesNotMatch(featuresMarkdown(), /\]\((?!https:\/\/)/);
});

test('a feature came in a version that has a tag, or in the one being released', () => {
  const { version } = JSON.parse(readFileSync('../packages/pengesa/package.json', 'utf8'));
  const known = ['next', version, ...versionTags().map((tag) => tag.slice(1))];
  for (const { name, since } of all) assert.ok(known.includes(since), `${name}: ${since}`);
});
