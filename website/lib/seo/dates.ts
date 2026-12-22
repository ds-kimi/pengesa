import type { Post } from '../blog/post/types.ts';
import type { DocPage } from '../docs/pages.ts';
import { cutSection } from '../docs/source.ts';
import { lastChange } from '../history/changed.ts';
import { sameSpaces, type Words, wordsOfCode } from '../history/words.ts';

// A page has one date. The sitemap, the structured data and the line on the page all ask here.

const known = new Map<string, string | undefined>();

/** The day the text of these files last changed, from the root of the repository. */
export function filesChanged(files: string[], words: Words = wordsOfCode): string | undefined {
  const days = files.map((file) => {
    if (!known.has(file)) known.set(file, lastChange(file, words));
    return known.get(file) ?? '';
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
  if (!known.has(key)) known.set(key, lastChange(file, words));
  return known.get(key);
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
