import { DIGITS, isReadable, scanBase64 } from '../../base64/scan.ts';

export const UNREADABLE = '\x01';

/**
 * What `value` holds when it is base64, `UNREADABLE` in the place of every
 * byte that is not readable; undefined when nothing there reads as text.
 */
export function readableText(value: string): string | undefined {
  if (value.length < 6 || !scanBase64(value).readable) return undefined;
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
