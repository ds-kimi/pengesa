import { web } from '../../web.ts';

const utf8 = new web.TextDecoder('utf-8', { fatal: false });
/** What `Buffer.from(value, 'base64')` skips, wherever it stands. */
const STRAY = /[^A-Za-z0-9+/_-]+/g;
/**
 * Shorter values are not read as base64: they are words, and three bytes
 * decoded from one match an operator of the developer's now and then.
 */
const MIN_LENGTH = 6;
/** From this length on, what a value decodes to is also looked for transformed. */
const MIN_TRANSFORMED = 8;
/** Up to this many bytes, text is recognised without a readable stretch. */
const SHORT = 64;

export interface Base64Texts {
  /** Text the client encoded, which the application may go on to unpack. */
  texts: string[];
  /** Other readings, only looked for as they are. */
  asIs: string[];
}

/** True when decoded bytes hold control characters: data, not a value. */
function isBinary(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 9 || (code > 13 && code < 32)) return true;
  }
  return false;
}

/** The bytes, one character each. Everything after the first `=` is dropped, as Node does. */
function bytesOf(value: string): { binary: string; strays: boolean } | undefined {
  const equals = value.indexOf('=');
  const head = equals < 0 ? value : value.slice(0, equals);
  const sent = head.replace(STRAY, '');
  if (sent.length < MIN_LENGTH) return undefined;
  const whole = sent.length % 4 === 1 ? sent.slice(0, -1) : sent;
  const binary = web.atob(whole.replace(/-/g, '+').replace(/_/g, '/'));
  return { binary, strays: sent.length !== head.length };
}

/**
 * What a value holds when it is base64 or base64url, read as leniently as
 * `Buffer.from` reads it: a client can put a `!` in the middle, or a byte
 * that is not UTF-8 after the payload, and the application still gets the
 * payload. Most values are not base64 and decode to noise. That is kept only
 * when a stretch of it reads as text, a longer one for a value that `atob`
 * would refuse, or all prose would count.
 */
export function base64Texts(value: string): Base64Texts {
  const read = bytesOf(value);
  if (!read) return { texts: [], asIs: [] };
  const { binary, strays } = read;
  const readable = strays ? /[ -~]{8}/ : /[ -~]{3}/;
  // Before anything that costs more: a body can hold a megabyte of prose.
  // Control characters are the same before and after the decoder, which costs most here.
  if ((binary.length > SHORT || isBinary(binary)) && !readable.test(binary))
    return { texts: [], asIs: [] };
  const ascii = !/[\x80-\xff]/.test(binary);
  const text = ascii ? binary : utf8.decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
  // `atob` and `toString('latin1')` give the bytes, `toString()` the text.
  const readings = ascii ? [text] : [text, binary];
  if (!text.includes('\ufffd') && !isBinary(text))
    return value.length < MIN_TRANSFORMED
      ? { texts: [], asIs: readings }
      : { texts: [text], asIs: readings.slice(1) };
  return { texts: [], asIs: readable.test(binary) ? readings : [] };
}
