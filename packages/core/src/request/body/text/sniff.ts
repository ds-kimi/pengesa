import { web } from '../../../web.ts';

const loose = new web.TextDecoder('utf-8', { fatal: false });
const strict = new web.TextDecoder('utf-8', { fatal: true });
/** How JSON, XML and a form begin. No image, archive or PDF does. */
const PARSED = /^\s*(?:[[{"<]|[\w.~%+\-[\]]{1,100}=)/;

/**
 * The body as text when its bytes are UTF-8 text, whatever its type says.
 * A body that begins like one an application parses is text with a broken
 * or a zero byte in it too: `request.json()` and `request.text()` replace
 * the byte and give the rest, so one byte would hide the whole body.
 */
export function sniffText(bytes: Uint8Array): string | undefined {
  let text: string;
  try {
    text = strict.decode(bytes);
    if (!text.includes('\0')) return text;
  } catch {
    text = loose.decode(bytes);
  }
  return PARSED.test(text) ? text : undefined;
}
