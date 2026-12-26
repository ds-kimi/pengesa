import { web } from '../../../web.ts';
import { ends } from '../types.ts';

function utf32(bytes: Uint8Array, bigEndian: boolean): string {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let out = '';
  for (let i = 0; i < view.byteLength; i += 4) {
    const point = view.getUint32(i, !bigEndian);
    out += point <= 0x10ffff ? String.fromCodePoint(point) : '\ufffd';
  }
  return out;
}

/**
 * UTF-16 or UTF-32 as text. Without an `order` in the name both are read, the
 * likely one first: iconv, under every body parser, finds the order from the
 * bytes, and the Encoding standard says little-endian whatever they are.
 */
export function wideText(bytes: Uint8Array, size: 2 | 4, order: string | undefined): string[] {
  // Half a character at the end is dropped by Node and iconv, not replaced.
  const whole = bytes.subarray(0, bytes.length - (bytes.length % size));
  const read = (end: string) =>
    size === 4 ? utf32(whole, end === 'be') : new web.TextDecoder(`utf-16${end}`).decode(whole);
  if (order) return [read(order)];
  const big = whole[0] === 0 || (whole[0] === 0xfe && whole[1] === 0xff);
  return (big ? ['be', 'le'] : ['le', 'be']).map(read);
}

/** A client can send a name of a megabyte. One like that is a charset nobody here knows. */
const LONG_NAME = 64;

/**
 * The charsets to read a text in, UTF-8 left out. `utf-32` can be spelled in
 * as many ways as there are places for a dash, and each would be read.
 */
export function charsetsToRead(charsets: readonly string[]): readonly string[] {
  const names = charsets.map((name) => {
    const plain = name.replace(/[^\da-z]/g, '');
    const isWide = /^(?:utf16|ucs2|utf32)(?:le|be)?$|^utf7(?:imap)?$/.test(plain);
    if (isWide) return plain;
    return name.length < LONG_NAME ? name : 'unknown';
  });
  // Cut by place, repeats included: one named early and again at the end is at the end.
  return [
    ...new Set(
      ends(
        names.filter((name) => name && !/^utf-?8$/.test(name)),
        12,
      ),
    ),
  ];
}
