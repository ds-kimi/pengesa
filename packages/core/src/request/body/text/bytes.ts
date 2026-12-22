import { web } from '../../../web.ts';

const loose = new web.TextDecoder('utf-8', { fatal: false });

/** One character per byte: the text is latin1. */
export function binaryText(bytes: Uint8Array): string {
  let out = '';
  // `apply` on the array itself: spreading it is five times slower.
  for (let i = 0; i < bytes.length; i += 8192)
    out += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192) as unknown as number[]);
  return out;
}

/**
 * Bytes as text that can be searched and cut, and turned back by `bytesOf`.
 * An upload is a megabyte of it on the path of a request, so the decoder of
 * the platform makes it where there is one: `x-user-defined` keeps ASCII and
 * puts the byte 0x80 at U+F780, whose low byte is the byte.
 */
export function byteText(bytes: Uint8Array): string {
  try {
    return new web.TextDecoder('x-user-defined').decode(bytes);
  } catch {
    return binaryText(bytes);
  }
}

/** The bytes `byteText` was given, for the whole of its text or a piece. */
export function bytesOf(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

/** A piece of byte text read as UTF-8, then as latin1 when that is another text. */
export function textsOf(piece: string): [string, ...string[]] {
  if (!/[^\0-\x7f]/.test(piece)) return [piece];
  const bytes = bytesOf(piece);
  return [loose.decode(bytes), binaryText(bytes)];
}
