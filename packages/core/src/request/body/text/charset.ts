import { web } from '../../../web.ts';
import { headerParam } from '../content-type.ts';
import { utf7Decode } from './utf7.ts';

const loose = new web.TextDecoder('utf-8', { fatal: false });
const strict = new web.TextDecoder('utf-8', { fatal: true });
/** Charsets in which ASCII bytes are the ASCII characters, read as UTF-8. */
const ASCII_BASED = /^(?:utf-?8|us-ascii|ascii|iso-8859-\d+|latin1|windows-125\d)$/;

function latin1(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 8192)
    out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return out;
}

function utf32(bytes: Uint8Array, bigEndian: boolean): string {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength - (bytes.length % 4));
  let out = '';
  for (let i = 0; i < view.byteLength; i += 4) {
    const point = view.getUint32(i, !bigEndian);
    out += point <= 0x10ffff ? String.fromCodePoint(point) : '\ufffd';
  }
  return out;
}

/**
 * The body as text in the charset its content type names, the way a body
 * parser decodes it. Undefined for a charset that cannot be decoded here:
 * the body is then input nobody has looked at, and the caller says so.
 */
export function decodeBody(bytes: Uint8Array, contentType: string): string | undefined {
  const charset = (headerParam(contentType, 'charset') ?? '').toLowerCase();
  if (!charset || ASCII_BASED.test(charset)) return loose.decode(bytes);
  if (charset === 'utf-7' || charset === 'utf7') return utf7Decode(latin1(bytes));
  if (charset.startsWith('utf-32')) return utf32(bytes, charset.endsWith('be'));
  try {
    return new web.TextDecoder(charset).decode(bytes);
  } catch {
    return undefined;
  }
}

/** The body as text when its bytes are UTF-8 text, whatever its type says. */
export function sniffText(bytes: Uint8Array): string | undefined {
  try {
    const text = strict.decode(bytes);
    return text.includes('\0') ? undefined : text;
  } catch {
    return undefined;
  }
}
