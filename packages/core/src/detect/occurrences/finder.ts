import { eachOffset } from './repeating.ts';

/** Up to this length of a sink argument, `indexOf` is quick whatever it looks for. */
const SMALL = 1_024;
const SMALL_TABLE = 32_768;
/** Characters added to the hash of a gram push out the oldest after this many bits. */
const BITS_EACH = 5;
/** Characters of a text looked for before its rarest piece is worked out. */
const START = 16;
/** Comparing a text at every place of its rarest gram may read the argument this many times. */
const READS = 8;

/** Offset of `text` in one sink argument from `from` on, or -1. */
export type Finder = (text: string, from?: number) => number;

/** How often each gram (3 or 4 characters, by its hash) occurs in `haystack`. */
function countGrams(haystack: string, bits: number): Uint32Array {
  const counts = new Uint32Array(1 << bits);
  const mask = counts.length - 1;
  for (let i = 0, hash = 0; i < haystack.length; i++) {
    hash = ((hash << BITS_EACH) ^ haystack.charCodeAt(i)) & mask;
    counts[hash] = (counts[hash] as number) + 1;
  }
  return counts;
}

/** Where in `text` its rarest gram starts, and how often that one occurs. */
function rarest(text: string, counts: Uint32Array, size: number) {
  const mask = counts.length - 1;
  let at = 0;
  let count = Number.POSITIVE_INFINITY;
  for (let i = 0, hash = 0; i < text.length && count > 0; i++) {
    hash = ((hash << BITS_EACH) ^ text.charCodeAt(i)) & mask;
    const seen = counts[hash] as number;
    if (i < size - 1 || seen >= count) continue;
    count = seen;
    at = i - size + 1;
  }
  return { at, count };
}

/**
 * Searches `haystack` for many texts. `indexOf` compares a text again at each
 * place where a part of it fits. A client that sends one long text of
 * `1||1||1||...` and fifty that differ from it in one character held a
 * server for minutes with 100 kB, as soon as the long one was in a query. So
 * a text is looked for where its rarest piece is, and mostly there is none.
 */
export function finderOf(haystack: string): Finder {
  if (haystack.length <= SMALL) return (text, from) => haystack.indexOf(text, from);
  const bits = haystack.length <= SMALL_TABLE ? 3 * BITS_EACH : 4 * BITS_EACH;
  const size = bits / BITS_EACH;
  let counts: Uint32Array | undefined;
  return (text, from = 0) => {
    if (text.length <= 2 * size) return haystack.indexOf(text, from);
    if (text.length > haystack.length - from) return -1;
    // Most texts are not there, or are where their start is first.
    const first = haystack.indexOf(text.slice(0, START), from);
    if (first < 0 || haystack.startsWith(text, first)) return first;
    counts ??= countGrams(haystack, bits);
    const { at, count } = rarest(text, counts, size);
    if (!count) return -1;
    if (count * text.length > READS * haystack.length) {
      let found = -1;
      eachOffset(haystack, text, from, (offset) => {
        found = offset;
        return false;
      });
      return found;
    }
    const gram = text.slice(at, at + size);
    let next = haystack.indexOf(gram, from + at);
    while (next >= 0 && !haystack.startsWith(text, next - at)) {
      next = haystack.indexOf(gram, next + 1);
    }
    return next < 0 ? -1 : next - at;
  };
}
