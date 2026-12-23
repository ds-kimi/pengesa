import { type Grams, gramsOf, type Rarest, rarest } from './grams.ts';
import { eachOffset } from './repeating.ts';

/** Up to this length, `indexOf` costs too little to look for anything better. */
const SMALL = 1_024;
/** Texts looked for one by one before the argument is read once for all of them. */
const FEW = 128;
/** Characters of a text looked for before its rarest piece is worked out. */
const START = 16;
/** Comparing a text at every place of its rarest gram may read the argument this many times. */
const READS = 8;

/** Offset of `text` in one sink argument from `from` on, or -1. */
export type Finder = (text: string, from?: number) => number;

/** The text searched for last; `place` moves on to where its rarest gram was looked at last. */
interface Search extends Rarest {
  text: string;
}

/** Where the text of `search` is from `from` on, looked for only where its rarest gram is. */
function findByGram(haystack: string, next: Uint32Array, search: Search, from: number): number {
  const { text, end, count } = search;
  if (count * text.length > READS * haystack.length) {
    let found = haystack.indexOf(text.slice(0, START), from);
    if (found < 0 || haystack.startsWith(text, found)) return found;
    found = -1;
    eachOffset(haystack, text, from, (offset) => {
      found = offset;
      return false;
    });
    return found;
  }
  for (; search.place; search.place = next[search.place - 1] as number) {
    const start = search.place - 1 - end;
    if (start >= from && haystack.startsWith(text, start)) return start;
  }
  return -1;
}

/**
 * Searches `haystack` for many texts. `indexOf` compares a text again at each
 * place where a part of it fits. A client that sends one long text of
 * `1||1||1||...` and fifty that differ from it in one character held a
 * server for minutes with 100 kB, as soon as the long one was in a query. So
 * a text is looked for where its rarest piece is, and mostly there is none.
 * The places are kept: 2,000 texts of dashes, each searched for in 70 kB of
 * them, held it for a second.
 */
export function finderOf(haystack: string): Finder {
  if (haystack.length <= SMALL) return (text, from) => haystack.indexOf(text, from);
  let grams: Grams | undefined;
  let asked = 0;
  let last: Search | undefined;
  let before = 0;
  return (text, from = 0) => {
    if (text.length > haystack.length - from) return -1;
    if (!grams && ++asked <= FEW) {
      // Most texts are not there, or are where their start is first.
      const first = haystack.indexOf(text.slice(0, START), from);
      if (first < 0 || haystack.startsWith(text, first)) return first;
    }
    if (text.length < 4) return haystack.indexOf(text, from);
    grams ??= gramsOf(haystack);
    // Goes on where it was: from the first place again, thousands of them are looked at each time.
    if (last?.text !== text || from < before) last = { text, ...rarest(text, grams) };
    before = from;
    return findByGram(haystack, grams.next, last, from);
  };
}
