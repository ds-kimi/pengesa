/** By code: the six bits of a base64 digit, plus one. */
export const DIGITS: Uint8Array = digits();

function digits(): Uint8Array {
  const out = new Uint8Array(128);
  const all = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  for (let i = 0; i < all.length; i++) out[all.charCodeAt(i)] = i + 1;
  out[45] = 63;
  out[95] = 64;
  return out;
}

export const isReadable = (byte: number): boolean => byte >= 32 && byte < 127;

/** What a value would be as base64. */
export interface Scan {
  /** Digits up to the first `=`. */
  digits: number;
  /** True when enough characters in a row read as text: more of them for a value that `atob` refuses. */
  readable: boolean;
  /** True when the bytes are no text: a control character other than a blank, or surely not UTF-8. */
  binary: boolean;
}

/**
 * Reads `value` as base64 without decoding it. Every value of a request is
 * asked, each number and name of an import too, and nearly all are none:
 * decoding them to find out took most of the time that their forms take.
 */
export function scanBase64(value: string): Scan {
  let bits = 0;
  let digits = 0;
  let run = 0;
  let longest = 0;
  let strays = false;
  let binary = false;
  /** Bytes that the character begun still needs. */
  let open = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code === 61) break;
    const digit = code < 128 ? (DIGITS[code] as number) : 0;
    if (!digit) strays = true;
    if (!digit) continue;
    bits = (bits << 6) | (digit - 1);
    const place = digits++ & 3;
    if (!place) continue;
    const byte = (bits >> (6 - 2 * place)) & 0xff;
    if (byte < 128) binary ||= open > 0 || (byte < 32 && (byte < 9 || byte > 13));
    else if (byte < 192) binary ||= open-- <= 0;
    else {
      binary ||= open > 0;
      open = byte < 224 ? 1 : byte < 240 ? 2 : 3;
    }
    run = isReadable(byte) ? run + 1 : 0;
    if (run > longest) longest = run;
  }
  return { digits, readable: longest >= (strays ? 8 : 3), binary: binary || open > 0 };
}
