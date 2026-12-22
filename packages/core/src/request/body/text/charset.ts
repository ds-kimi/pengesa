import { web } from '../../../web.ts';
import { headerParam, startsJson } from '../content-type.ts';
import { utf7Decode } from './utf7.ts';
import { utf32 } from './utf32.ts';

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

const charsetOf = (contentType: string) =>
  (headerParam(contentType, 'charset') ?? '').toLowerCase();

/**
 * The body as text in the charset its content type names, the way a body
 * parser decodes it. Undefined for a charset that cannot be decoded here:
 * the body is then input nobody has looked at, and the caller says so.
 */
export function decodeBody(bytes: Uint8Array, contentType: string): string | undefined {
  const charset = charsetOf(contentType);
  if (!charset || ASCII_BASED.test(charset)) return loose.decode(bytes);
  if (charset === 'utf-7' || charset === 'utf7') return utf7Decode(latin1(bytes));
  if (charset.startsWith('utf-32')) return utf32(bytes, charset.endsWith('be'));
  try {
    return new web.TextDecoder(charset).decode(bytes);
  } catch {
    return undefined;
  }
}

/**
 * The body as UTF-8 when its charset names something else, else undefined.
 * `request.json()` and `request.text()` ignore the charset, and a client
 * picks it: read only as it says, the body would hide what the handler reads.
 */
export function decodeAsUtf8(bytes: Uint8Array, contentType: string): string | undefined {
  const charset = charsetOf(contentType);
  return !charset || ASCII_BASED.test(charset) ? undefined : loose.decode(bytes);
}

/**
 * The body as text when its bytes are UTF-8 text, whatever its type says.
 * JSON with a broken byte in it is still text: `request.json()` replaces
 * the byte and reads the rest.
 */
export function sniffText(bytes: Uint8Array): string | undefined {
  let text: string;
  try {
    text = strict.decode(bytes);
  } catch {
    text = loose.decode(bytes);
    if (!startsJson(text)) return undefined;
  }
  return text.includes('\0') ? undefined : text;
}
