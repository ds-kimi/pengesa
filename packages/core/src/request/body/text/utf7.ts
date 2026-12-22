import { web } from '../../../web.ts';

const SHIFTED = /\+([A-Za-z0-9+/]*)-?/g;
/** The form IMAP has for folder names, which iconv decodes as well: `&` shifts, `,` is `/`. */
const IMAP = /&([A-Za-z0-9+,]*)-?/g;

/** Base64 of UTF-16BE code units, as text; undefined when it is not that. */
function unshift(base64: string): string | undefined {
  try {
    const bytes = web.atob(base64);
    let out = '';
    for (let i = 0; i + 1 < bytes.length; i += 2)
      out += String.fromCharCode((bytes.charCodeAt(i) << 8) | bytes.charCodeAt(i + 1));
    return out;
  } catch {
    return undefined;
  }
}

/**
 * Decodes UTF-7 (RFC 2152): `+ACc-` is an apostrophe. Body parsers built on
 * iconv-lite decode it when the content type asks for `charset=utf-7`, which
 * writes every quote of a payload in letters and digits. `text` holds one
 * character per byte.
 */
export function utf7Decode(text: string, imap = false): string {
  return text.replace(imap ? IMAP : SHIFTED, (all: string, base64: string) =>
    base64 === '' ? (all[0] as string) : (unshift(base64.replace(/,/g, '/')) ?? all),
  );
}
