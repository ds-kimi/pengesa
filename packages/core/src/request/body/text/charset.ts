import { web } from '../../../web.ts';
import { listed } from '../listed.ts';
import { binaryText } from './bytes.ts';
import { utf7Decode } from './utf7.ts';
import { charsetsToRead, wideText } from './wide.ts';

const loose = new web.TextDecoder('utf-8', { fatal: false });
const PARAM = /[;,]\s*charset\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^;,\s]*))/gi;
/** Charsets in which ASCII bytes are the ASCII characters, read as UTF-8 first. */
const ASCII_BASED = /^(?:utf-?8|us-ascii|ascii|iso-8859-\d+|latin-?1|binary|windows-125\d)$/;

/**
 * The charsets a content type names, the first and the last of many. Of two,
 * Express 4 takes the last and Express 5 the first, and a name in quotes can
 * be escaped.
 */
export function charsetsOf(contentType: string): readonly string[] {
  const names = listed(contentType, 'charset', PARAM).map(([, quoted, token]) =>
    (quoted?.replace(/\\(.)/g, '$1') ?? token ?? '').trim().toLowerCase(),
  );
  return charsetsToRead(names);
}

/** True when a reader that ignores `charset` still sees every ASCII character: `binary`, `latin1`. */
export const keepsAscii = (charset: string): boolean => ASCII_BASED.test(charset);

/** The texts decoders of `charset` make of `bytes`; none when nothing here knows it. */
function decodeAs(bytes: Uint8Array, charset: string): string[] {
  // Signs do not count for iconv: `utf-16-be` is `utf-16be`.
  const plain = charset.replace(/[^\da-z]/g, '');
  const [, kind, order] = /^(utf16|ucs2|utf32)(le|be)?$/.exec(plain) ?? [];
  if (kind) return wideText(bytes, kind === 'utf32' ? 4 : 2, order);
  if (/^utf7(?:imap)?$/.test(plain)) return [utf7Decode(binaryText(bytes), plain !== 'utf7')];
  try {
    return [new web.TextDecoder(charset).decode(bytes)];
  } catch {
    return [];
  }
}

/**
 * The body as text in the charset its content type names, the way a body
 * parser decodes it. Undefined for a charset that cannot be decoded here:
 * the body is then input nobody has looked at, and the caller says so.
 */
export function decodeBody(bytes: Uint8Array, contentType: string): string | undefined {
  const named = charsetsOf(contentType).filter((charset) => !keepsAscii(charset));
  if (!named.length) return loose.decode(bytes);
  const texts = named.map((charset) => decodeAs(bytes, charset)[0]);
  return texts.includes(undefined) ? undefined : texts[0];
}

/**
 * Every text that readers who honour one of `charsets`, or ignore them, make
 * of the same bytes; none when they say UTF-8. `latin1` has two readings: the
 * Encoding standard means windows-1252, iconv and Node one character a byte.
 */
export function charsetForms(bytes: Uint8Array, charsets: readonly string[]): string[] {
  const named = charsetsToRead(charsets);
  if (!named.length) return [];
  const forms = [loose.decode(bytes), ...named.flatMap((charset) => decodeAs(bytes, charset))];
  if (named.some(keepsAscii)) forms.push(binaryText(bytes));
  return [...new Set(forms)];
}
