import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Feature } from '../../../scripts/features/list.ts';
import { git, versionTags } from '../history/git.ts';

const LIST = 'docs/features.json';

/** The list that the README is written from, with what is not released yet. */
export const allFeatures: Feature[] = JSON.parse(
  readFileSync(join(process.cwd(), '..', LIST), 'utf8'),
);

/** As the last release has it: what was added or reworded since is not out. */
export function releasedFeatures(): Feature[] {
  const tag = versionTags().at(-1) ?? '';
  // The list is younger than the first versions.
  const there = git('ls-tree', '--name-only', tag, LIST).trim();
  const list: Feature[] = there ? JSON.parse(git('show', `${tag}:${LIST}`)) : allFeatures;
  return list.filter(({ since }) => since !== 'next');
}
