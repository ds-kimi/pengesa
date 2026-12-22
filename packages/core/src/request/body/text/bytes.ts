import { web } from '../../../web.ts';

const loose = new web.TextDecoder('utf-8', { fatal: false });

/** One character per byte, so that text can be cut without losing a byte. */
export function binaryText(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 8192)
    out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return out;
}

/** The bytes `binaryText` was given. */
export function bytesOf(binary: string): Uint8Array {
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Binary text read as UTF-8. */
export function utf8Of(binary: string): string {
  return /[\x80-\xff]/.test(binary) ? loose.decode(bytesOf(binary)) : binary;
}
