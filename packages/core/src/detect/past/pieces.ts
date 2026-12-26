/** Characters of a piece. */
export const SIZE = 3;
const MULTIPLIER = 0x9e3779b1;

/** The pieces of three characters an argument holds, by hash and without case. */
export interface Pieces {
  table: Uint8Array;
  shift: number;
}

/** Characters next to which a value is not in the argument as it was sent, by code. */
export type Breaks = Uint8Array;

/**
 * Blanks are collapsed and trimmed, and the others are escaped in a query or
 * a command. From U+0080 to U+036F are the letters whose case or accents
 * change how long a text is; no piece holds one of these either, nor half of
 * a surrogate pair, which JSON escapes when it stands alone.
 */
export const WRITTEN: Breaks = breaksOf('\'"`\\%_');
/** The same for a path, cut into the names it is made of. */
export const NAMES: Breaks = breaksOf('\'"`\\%_/:?#');

function breaksOf(characters: string): Breaks {
  const breaks = new Uint8Array(0x370).fill(1);
  for (let code = 33; code < 127; code++)
    if (!characters.includes(String.fromCharCode(code))) breaks[code] = 0;
  return breaks;
}

/** Unicode has other pairs of cases than the 26 that the loops below fold. */
export function lowered(text: string): string {
  return /[^\0-\x7f]/.test(text) ? text.toLowerCase() : text;
}

/** One number for the characters `a`, `b` and `c`; never 0. */
export function hashOf(a: number, b: number, c: number): number {
  const mixed = Math.imul(Math.imul(a, 0x1003f) + b, 0x1003f) + c;
  return Math.imul(mixed ^ (mixed >>> 15), MULTIPLIER) >>> 0 || 1;
}

export function piecesOf(argument: string): Pieces {
  const text = lowered(argument);
  const bits = Math.min(Math.max(36 - Math.clz32(text.length), 12), 20);
  const pieces = { table: new Uint8Array(1 << bits), shift: 32 - bits };
  for (let i = 0, a = 0, b = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const c = code >= 65 && code <= 90 ? code + 32 : code;
    if (i >= SIZE - 1) pieces.table[hashOf(a, b, c) >>> pieces.shift] = 1;
    a = b;
    b = c;
  }
  return pieces;
}

/**
 * The mark of `text`: the hash of one of its pieces, 0 when it
 * is too short or too broken up to have one. With `pieces`, -1 as soon as a
 * piece is not among them: the argument then holds the text in no form.
 */
export function markOf(text: string, breaks: Breaks, pieces?: Pieces): number {
  let mark = 0;
  for (let i = 0, run = 0, a = 0, b = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x370 ? breaks[code] : (code & 0xf800) === 0xd800) {
      run = 0;
      continue;
    }
    const c = code >= 65 && code <= 90 ? code + 32 : code;
    if (++run >= SIZE) {
      const hash = hashOf(a, b, c);
      if (pieces && !pieces.table[hash >>> pieces.shift]) return -1;
      if (hash > mark) mark = hash;
    }
    a = b;
    b = c;
  }
  return mark;
}
