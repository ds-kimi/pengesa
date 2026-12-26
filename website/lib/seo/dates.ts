import type { Post } from '../blog/post/types.ts';
import type { DocPage } from '../docs/pages.ts';
import { cutSection } from '../docs/source.ts';
import { lastChange } from '../history/changed.ts';
import { sameSpaces, type Words, wordsOfCode } from '../history/words.ts';

// A page has one date. The sitemap, the structured data and the line on the page all ask here.

// Each day is read from the history with several programs, and a build has a worker for each core:
// the main process reads them once, in next.config.ts. Nothing while writing, or in a test.
const given: [string, string | null][] = JSON.parse(process.env.SITE_DAYS || '[]');
/** Nothing for a file that is not committed yet. */
export const knownDays = new Map(given.map(([file, day]) => [file, day ?? undefined]));

/** The day the text of these files last changed, from the root of the repository. */
export function filesChanged(files: string[], words: Words = wordsOfCode): string | undefined {
  const days = files.map((file) => {
    if (!knownDays.has(file)) knownDays.set(file, lastChange(file, words));
    return knownDays.get(file) ?? '';
  });
  return days.toSorted().at(-1) || undefined;
}

export function docChanged({ file, section }: Pick<DocPage, 'file' | 'section'>) {
  if (!section) return filesChanged([file], sameSpaces);
  const key = `${file}#${section}`;
  const words: Words = (source) => {
    try {
      return sameSpaces(cutSection(source, section, file));
    } catch {
      // An older version of the file, from before the section.
      return '';
    }
  };
  if (!knownDays.has(key)) knownDays.set(key, lastChange(file, words));
  return knownDays.get(key);
}

/** Never the day it was committed: a post is often written long before. */
export function postChanged({ date, updated }: Pick<Post, 'date' | 'updated'>) {
  return updated ?? date;
}

/** A list changes when a post joins it. */
export function listChanged(posts: Pick<Post, 'date'>[]): string | undefined {
  const newest = posts.map(({ date }) => date ?? '').toSorted();
  return newest.at(-1) || filesChanged(['website/lib/blog/pages.ts']);
}
