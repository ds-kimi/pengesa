import { web } from '../../web.ts';

const BASE64 = /^[A-Za-z0-9+/_-]{8,}={0,2}$/;
const utf8 = new web.TextDecoder('utf-8', { fatal: true });
const loose = new web.TextDecoder('utf-8', { fatal: false });

/** True when decoded bytes hold control characters: data, not a value. */
function isBinary(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 9 || (code > 13 && code < 32)) return true;
  }
  return false;
}

/**
 * Bytes, one character each, as UTF-8 text; throws when they are not. A
 * decoder that throws costs several microseconds, and most values that look
 * like base64 are a name or an id: a replacement character that was not sent
 * says the same for less.
 */
function utf8Text(binary: string): string | undefined {
  if (!/[\x80-\xff]/.test(binary)) return binary;
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  if (binary.includes('\xef\xbf\xbd')) return utf8.decode(bytes);
  const text = loose.decode(bytes);
  return text.includes('\ufffd') ? undefined : text;
}

/** The text a base64 (or base64url) value decodes to, when it is text. */
export function base64Text(value: string): string | undefined {
  if (!BASE64.test(value)) return undefined;
  try {
    const binary = web.atob(value.replace(/-/g, '+').replace(/_/g, '/'));
    return isBinary(binary) ? undefined : utf8Text(binary);
  } catch {
    return undefined;
  }
}
