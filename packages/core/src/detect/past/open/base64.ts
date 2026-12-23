/** By code: the six bits of a base64 digit, plus one. */
const DIGITS = digits();

function digits(): Uint8Array {
  const out = new Uint8Array(128);
  const all = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  for (let i = 0; i < all.length; i++) out[all.charCodeAt(i)] = i + 1;
  out[45] = 63;
  out[95] = 64;
  return out;
}

export const UNREADABLE = '\x01';

const isReadable = (byte: number): boolean => byte >= 32 && byte < 127;

/**
 * The most readable characters in a row in what `value` decodes to, 0 when
 * `base64Texts` would not ask for so few. Nothing is decoded: this is asked
 * of every number and every name of an import, and nearly all answer 0.
 */
function readableRun(value: string): number {
  let bits = 0;
  let count = 0;
  let run = 0;
  let longest = 0;
  let strays = false;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code === 61) break;
    const digit = code < 128 ? (DIGITS[code] as number) : 0;
    if (!digit) strays = true;
    if (!digit) continue;
    bits = (bits << 6) | (digit - 1);
    const place = count++ & 3;
    if (!place) continue;
    run = isReadable((bits >> (6 - 2 * place)) & 0xff) ? run + 1 : 0;
    if (run > longest) longest = run;
  }
  return longest >= (strays ? 8 : 3) ? longest : 0;
}

/**
 * What `value` holds when it is base64, `UNREADABLE` in the place of every
 * byte that is not readable; undefined when nothing there reads as text.
 */
export function readableText(value: string): string | undefined {
  if (value.length < 6 || !readableRun(value)) return undefined;
  let bits = 0;
  let count = 0;
  let text = '';
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code === 61) break;
    const digit = code < 128 ? (DIGITS[code] as number) : 0;
    if (!digit) continue;
    bits = (bits << 6) | (digit - 1);
    const place = count++ & 3;
    if (!place) continue;
    const byte = (bits >> (6 - 2 * place)) & 0xff;
    text += isReadable(byte) ? String.fromCharCode(byte) : UNREADABLE;
  }
  return text;
}
