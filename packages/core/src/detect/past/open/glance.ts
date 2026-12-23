import { hashOf, SIZE, WRITTEN } from '../pieces.ts';

/** Set in `Glance.flags` by the characters of a text. */
export const HAS = { coded: 2, letter: 4, wide: 8, latin: 16 } as const;

const CLASSES = classes();

function classes(): Uint8Array {
  const out = new Uint8Array(0x370);
  for (let code = 0; code < out.length; code++) {
    const isDigit = code >= 48 && code <= 57;
    out[code] = (WRITTEN[code] as number) | (isDigit ? 0 : HAS.letter);
    if (code >= 128) out[code] = (out[code] as number) | HAS.latin;
  }
  for (const code of [0, 37, 38, 92]) out[code] = (out[code] as number) | HAS.coded;
  return out;
}

/** What one reading of a text tells: its mark, as `markOf` gives it, and what is in it. */
export interface Glance {
  mark: number;
  flags: number;
}

/**
 * Reads `text` once into `out`. It is asked of each of the 100,000 values a
 * body can hold, in a process that may never have done it before, so all
 * questions that a loop over the characters answers are in the same loop.
 */
export function glance(text: string, out: Glance): void {
  let mark = 0;
  let flags = 0;
  for (let i = 0, run = 0, a = 0, b = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const kind = code < 0x370 ? (CLASSES[code] as number) : HAS.wide;
    flags |= kind;
    if (kind & 1) {
      run = 0;
      continue;
    }
    const c = code >= 65 && code <= 90 ? code + 32 : code;
    if (++run >= SIZE) {
      const hash = hashOf(a, b, c);
      if (hash > mark) mark = hash;
    }
    a = b;
    b = c;
  }
  out.mark = mark;
  out.flags = flags;
}
