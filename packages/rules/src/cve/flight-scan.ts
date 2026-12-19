/**
 * Finds the reference that CVE-2025-55182 is built on in a request body,
 * one chunk at a time and without keeping the body.
 *
 * A Flight reply is JSON in which a string such as `"$1:a:b"` means "chunk 1,
 * then property `a`, then `b`". The vulnerable decoder followed any property,
 * inherited ones included, which is how a reply reached `Function` through
 * `constructor` or `__proto__`. No legitimate reply walks through one of
 * these names, so a `"$...` string with such a segment is the attack on
 * every version (https://react.dev/blog/2025/12/03/critical-security-vulnerability-in-react-server-components).
 */
export interface FlightScanner {
  /** True once the shape has been seen; stays true. */
  push(chunk: string | Uint8Array): boolean;
}

export interface FlightScanOptions {
  /** Body is `application/x-www-form-urlencoded`: `%22` is a quote. */
  percentEncoded?: boolean | undefined;
}

const NAMES = ['__proto__', 'constructor', 'prototype'];
const LONGEST = 11;
const QUOTE = 0x22;
const DOLLAR = 0x24;
const COLON = 0x3a;
const BACKSLASH = 0x5c;
const PERCENT = 0x25;
/** Stands for an escape that cannot be part of a name (`\n`, `\t`...). */
const OTHER = 0x20;

interface State {
  /** The previous character opened or closed a string. */
  afterQuote: boolean;
  /** 0 outside a reference, 1 in its id, 2 in its path. */
  part: 0 | 1 | 2;
  segment: string;
  /** JSON escape in progress: 0 none, 1 after the backslash, 2 to 5 in `\uXXXX`. */
  escape: number;
  code: number;
  /** Characters of a `%XX` still to come, and the ones read so far. */
  percent: number;
  byte: number;
}

/**
 * Takes one decoded character. Quotes are not paired: every quote may open
 * a reference, so a stray quote in an earlier part cannot shift the scanner
 * out of step with the decoder. The id is not checked either, because the
 * decoder reads it with `parseInt` and accepts padding and trailing text.
 */
function take(state: State, c: number, escaped: boolean): boolean {
  if ((c === QUOTE && !escaped) || (c === COLON && state.part)) {
    const hit = state.part === 2 && NAMES.includes(state.segment);
    state.part = c === QUOTE ? 0 : 2;
    state.afterQuote = c === QUOTE;
    state.segment = '';
    return hit;
  }
  if (state.afterQuote) state.part = c === DOLLAR ? 1 : 0;
  else if (state.part === 2 && state.segment.length <= LONGEST)
    state.segment += String.fromCharCode(c);
  state.afterQuote = false;
  return false;
}

/** Resolves JSON string escapes, so `\u005f_proto__` reads as the decoder reads it. */
function unescapeJson(state: State, c: number): boolean {
  if (state.escape === 0) {
    if (c !== BACKSLASH) return take(state, c, false);
    state.escape = 1;
    return false;
  }
  if (state.escape === 1) {
    state.escape = c === 0x75 ? 2 : 0;
    state.code = 0;
    if (state.escape) return false;
    return take(state, c === QUOTE || c === BACKSLASH || c === 0x2f ? c : OTHER, true);
  }
  const digit = Number.parseInt(String.fromCharCode(c), 16);
  if (Number.isNaN(digit)) {
    state.escape = 0;
    return unescapeJson(state, c);
  }
  state.code = state.code * 16 + digit;
  if (++state.escape < 6) return false;
  state.escape = 0;
  return take(state, state.code, true);
}

/** Resolves `%XX` and `+` for a form-encoded body. */
function unpercent(state: State, c: number): boolean {
  if (state.percent === 0) {
    if (c !== PERCENT) return unescapeJson(state, c === 0x2b ? OTHER : c);
    state.percent = 2;
    state.byte = 0;
    return false;
  }
  const digit = Number.parseInt(String.fromCharCode(c), 16);
  state.percent = Number.isNaN(digit) ? 0 : state.percent - 1;
  state.byte = state.byte * 16 + (Number.isNaN(digit) ? 0 : digit);
  return state.percent === 0 && !Number.isNaN(digit) && unescapeJson(state, state.byte);
}

/** A scanner for one request body. Memory use does not grow with the body. */
export function flightScanner(options: FlightScanOptions = {}): FlightScanner {
  const state: State = {
    afterQuote: false,
    part: 0,
    segment: '',
    escape: 0,
    code: 0,
    percent: 0,
    byte: 0,
  };
  const step = options.percentEncoded ? unpercent : unescapeJson;
  let found = false;
  return {
    push(chunk) {
      const text = typeof chunk === 'string';
      for (let i = 0; i < chunk.length && !found; i++) {
        const c = text ? chunk.charCodeAt(i) : (chunk[i] as number);
        // A part sent as UTF-16 is this text with a zero byte beside each
        // character, and busboy decodes it by the part's charset.
        if (c !== 0) found = step(state, c);
      }
      return found;
    },
  };
}
