import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { LIST, type Problem, type Read, root } from '../list.ts';

const CHANGESET = /^\.changeset\/(?!README).+\.md$/;
/** Written by who has nothing to add to the list of features. A comment stays out of the changelog. */
const NOTHING = /nothing to tell: *\S.{9,}/i;

export const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const lines = (text: string) => text.split('\n').filter(Boolean);

/** What the branch adds to `base`, with what is not committed yet. Nothing on a copy without `base`. */
export function changedSince(base: string): string[] | undefined {
  try {
    const from = git('merge-base', base, 'HEAD').trim();
    const changed = lines(git('diff', '--name-only', '--diff-filter=AM', from));
    return [...changed, ...lines(git('ls-files', '--others', '--exclude-standard'))];
  } catch {
    return undefined;
  }
}

/** A change that people will want to know about is in the list, or says why it is not. */
export function changesetProblems(changed: readonly string[], read: Read): Problem[] {
  if (changed.includes(LIST)) return [];
  return changed
    .filter((file) => CHANGESET.test(file))
    .filter((file) => /^"pengesa": (?:minor|major)$/m.test(read(file)) && !NOTHING.test(read(file)))
    .map(
      (file) =>
        `${file} announces something new, and ${LIST} did not change. Add it there and run pnpm docs:sync, or add a line to the changeset: <!-- Nothing to tell: the reason -->`,
    );
}

/** Those that wait for the next version: `changeset version` removes them. */
export const pendingChangesets = (folder: string = root): string[] =>
  readdirSync(join(folder, '.changeset'))
    .map((file) => `.changeset/${file}`)
    .filter((file) => CHANGESET.test(file));
