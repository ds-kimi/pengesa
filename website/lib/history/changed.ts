import { gitIn } from './git.ts';
import type { Words } from './words.ts';

const whole = new Set<string>();

/** Every date would be the one of the oldest commit there is. */
function needWholeHistory(root: string): void {
  if (whole.has(root)) return;
  if (gitIn(root, 'rev-parse', '--is-shallow-repository').trim() === 'true')
    throw new Error(
      'The history is cut, so the dates of the pages would be wrong: fetch all of it',
    );
  whole.add(root);
}

function versionsOf(file: string, root: string): { day: string; commit: string; path: string }[] {
  const format = '--format=%x00%cs %H';
  const log = gitIn(root, 'log', '--follow', '--name-only', format, '--', file);
  return log
    .split('\0')
    .slice(1)
    .map((entry) => {
      const [head = '', path = ''] = entry.split('\n').filter(Boolean);
      const [day = '', commit = ''] = head.split(' ');
      return { day, commit, path };
    });
}

/** The day the words of a file last changed. Nothing for a file that is not committed yet. */
export function lastChange(file: string, words: Words, root = '..'): string | undefined {
  needWholeHistory(root);
  const [newest, ...older] = versionsOf(file, root).filter(({ path }) => path);
  if (!newest) return undefined;
  const read = (one: typeof newest) => words(gitIn(root, 'show', `${one.commit}:${one.path}`));
  const now = read(newest);
  let since = newest.day;
  for (const version of older) {
    if (read(version) !== now) break;
    since = version.day;
  }
  return since;
}
