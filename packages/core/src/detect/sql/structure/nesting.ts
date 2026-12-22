import type { Token } from '../token.ts';

/** How deep a nested comment is before each character, and where it first gets less deep. */
interface Depths {
  at: Int32Array;
  /** For each place, the first one after it that is less deep; past the end when none is. */
  below: Int32Array;
}

// A client chooses how long the comment is and how often a value occurs in
// it. The comment is read once, and each occurrence asks about its two ends.
const read = new WeakMap<Token, Depths>();

function depthsOf(token: Token, marks: Uint8Array, opener: number): Depths {
  let depths = read.get(token);
  if (depths) return depths;
  const size = marks.length + 1;
  const at = new Int32Array(size);
  for (let i = 0; i < marks.length; i++) {
    const step = marks[i] ? (marks[i] === opener ? 1 : -1) : 0;
    at[i + 1] = (at[i] as number) + step;
  }
  const below = new Int32Array(size);
  const nearest = new Map<number, number>();
  for (let i = size - 1; i >= 0; i--) {
    below[i] = nearest.get((at[i] as number) - 1) ?? size;
    nearest.set(at[i] as number, i);
  }
  depths = { at, below };
  read.set(token, depths);
  return depths;
}

/**
 * True when the text at `[from, to)` inside a comment leaves its depth as it
 * was, and never closes more than it opened. `marks` says what starts at
 * each character; `opener` is the mark of one that opens.
 */
export function isBalanced(
  token: Token,
  marks: Uint8Array,
  opener: number,
  [from, to]: readonly [number, number],
): boolean {
  const { at, below } = depthsOf(token, marks, opener);
  return at[to] === at[from] && (below[from] as number) > to;
}
