import type { Problem, Read } from '../list.ts';
import { figure } from './figures.ts';
import { LISTS } from './lists/index.ts';
import { brokenMarks, fill, markedParts } from './syntax.ts';

/** The pages with marked parts, and the parts each cannot do without. */
export const PAGES: Readonly<Record<string, string[]>> = {
  'README.md': ['features', 'frameworks', 'drivers', 'commands', 'node'],
  'llms.txt': ['names', 'node'],
};

const write = (name: string, read: Read) => LISTS[name]?.(read) ?? figure(name, read);

/** The page as `pnpm docs:sync` writes it. */
export const synced = (page: string, read: Read): string =>
  fill(read(page), (name) => write(name, read));

export function markProblems(read: Read): Problem[] {
  return Object.entries(PAGES).flatMap(([page, needed]) => {
    const text = read(page);
    if (brokenMarks(text)) {
      return [
        `${page}: a mark <!-- sync:name --> or <!-- /sync --> has no partner. Correct it by hand.`,
      ];
    }
    const has = markedParts(text);
    const absent = needed
      .filter((name) => !has.some((part) => part.name === name))
      .map(
        (name) =>
          `${page}: the part "${name}" is gone. Put <!-- sync:${name} --><!-- /sync --> back, then run pnpm docs:sync.`,
      );
    const stale = has
      .filter(({ name, text: now }) => now !== write(name, read))
      .map(
        ({ name }) =>
          `${page}: the part "${name}" is not what its source says. Run pnpm docs:sync.`,
      );
    return [...absent, ...new Set(stale)];
  });
}
