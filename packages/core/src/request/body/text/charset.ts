import { web } from '../../../web.ts';
import { headerParam } from '../content-type.ts';
import { binaryText } from './bytes.ts';
import { utf7Decode } from './utf7.ts';
import { utf32 } from './utf32.ts';

const loose = new web.TextDecoder('utf-8', { fatal: false });
/** Charsets in which ASCII bytes are the ASCII characters, read as UTF-8 first. */
const ASCII_BASED = /^(?:utf-?8|us-ascii|ascii|iso-8859-\d+|latin-?1|binary|windows-125\d)$/;

export const charsetOf = (contentType: string): string =>
  (headerParam(contentType, 'charset') ?? '').toLowerCase();

function decodeAs(bytes: Uint8Array, charset: string): string | undefined {
  if (charset === 'utf-7' || charset === 'utf7') return utf7Decode(binaryText(bytes));
  if (charset.startsWith('utf-32')) return utf32(bytes, charset.endsWith('be'));
  // Half a character at the end is dropped by Node and iconv, not replaced.
  const whole = charset.startsWith('utf-16') ? bytes.length - (bytes.length % 2) : bytes.length;
  try {
    return new web.TextDecoder(charset).decode(bytes.subarray(0, whole));
  } catch {
    return undefined;
  }
}

/**
 * The body as text in the charset its content type names, the way a body
 * parser decodes it. Undefined for a charset that cannot be decoded here:
 * the body is then input nobody has looked at, and the caller says so.
 */
export function decodeBody(bytes: Uint8Array, contentType: string): string | undefined {
  const charset = charsetOf(contentType);
  return !charset || ASCII_BASED.test(charset) ? loose.decode(bytes) : decodeAs(bytes, charset);
}

/**
 * Every text that readers who honour `charset`, or ignore it, make of the
 * same bytes; none when it says UTF-8. `latin1` has two readings: the
 * Encoding standard means windows-1252, iconv and Node one character a byte.
 */
export function charsetForms(bytes: Uint8Array, charset: string): string[] {
  if (!charset || /^utf-?8$/.test(charset)) return [];
  const forms = [loose.decode(bytes), decodeAs(bytes, charset)];
  if (ASCII_BASED.test(charset)) forms.push(binaryText(bytes));
  return [...new Set(forms.filter((form) => form !== undefined))];
}
