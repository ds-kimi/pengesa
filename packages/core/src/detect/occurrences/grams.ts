/** Characters added to the hash of a gram push out the oldest after this many bits. */
const BITS_EACH = 5;
/** Up to this length, 15 bits tell enough grams apart. */
const SMALL_TABLE = 32_768;

/** Where each gram (3 or 4 characters, by its hash) stands in a text. */
export interface Grams {
  /** Characters of a gram. */
  size: number;
  /** By hash: how many grams have it, and one more than where the first of them ends. */
  counts: Uint32Array;
  first: Uint32Array;
  /** By where a gram ends: one more than where the next with its hash does; 0 after the last. */
  next: Uint32Array;
}

export function gramsOf(haystack: string): Grams {
  const bits = haystack.length <= SMALL_TABLE ? 3 * BITS_EACH : 4 * BITS_EACH;
  const size = bits / BITS_EACH;
  const counts = new Uint32Array(1 << bits);
  const first = new Uint32Array(1 << bits);
  const next = new Uint32Array(haystack.length);
  const mask = counts.length - 1;
  // From the end, so that the first place is the last one written.
  for (let i = haystack.length - 1; i >= size - 1; i--) {
    let hash = 0;
    for (let at = i - size + 1; at <= i; at++) hash = (hash << BITS_EACH) ^ haystack.charCodeAt(at);
    hash &= mask;
    next[i] = first[hash] as number;
    first[hash] = i + 1;
    counts[hash] = (counts[hash] as number) + 1;
  }
  return { size, counts, first, next };
}

/** The rarest gram of a text. */
export interface Rarest {
  /** Where it ends in the text. */
  end: number;
  /** How many grams of the argument have its hash, and the first of their places. */
  count: number;
  place: number;
}

export function rarest(text: string, { size, counts, first }: Grams): Rarest {
  const mask = counts.length - 1;
  let end = 0;
  let count = Number.POSITIVE_INFINITY;
  let place = 0;
  for (let i = 0, hash = 0; i < text.length && count > 0; i++) {
    hash = ((hash << BITS_EACH) ^ text.charCodeAt(i)) & mask;
    const seen = counts[hash] as number;
    if (i < size - 1 || seen >= count) continue;
    count = seen;
    end = i;
    place = first[hash] as number;
  }
  return { end, count, place };
}
