import { web } from '../web.ts';

// Told to ignore the byte order mark, a decoder keeps it. It would drop the one
// that starts any run of escapes, where `decodeURIComponent` gives a character.
const utf8 = new web.TextDecoder('utf-8', { fatal: false, ignoreBOM: true });

/** Under this a refusal, which is an exception, costs more than the text does. */
const LONG = 256;

/**
 * A long text decoded by the platform, twelve times faster than one escape at a
 * time. Undefined for a short one, and for one with an escape that is broken.
 */
export function decodeWhole(input: string, plus = false): string | undefined {
  if (input.length < LONG) return undefined;
  try {
    return decodeURIComponent(plus ? input.replace(/\+/g, ' ') : input);
  } catch {
    return undefined;
  }
}

function hexValue(code: number): number {
  if (code >= 48 && code <= 57) return code - 48; // 0-9
  const lower = code | 0x20;
  if (lower >= 97 && lower <= 102) return lower - 87; // a-f
  return -1;
}

function escapedByte(input: string, i: number): number {
  if (input.charCodeAt(i) !== 37 /* % */ || i + 2 >= input.length) return -1;
  const hi = hexValue(input.charCodeAt(i + 1));
  const lo = hexValue(input.charCodeAt(i + 2));
  return hi >= 0 && lo >= 0 ? hi * 16 + lo : -1;
}

/**
 * Percent-decodes once. Malformed escapes are kept as they are, and byte
 * sequences are decoded as UTF-8 with replacement characters, so this never
 * throws (unlike `decodeURIComponent`). With `plus`, `+` becomes a space, as
 * in query strings and form bodies.
 */
export function percentDecode(input: string, plus = false): string {
  if (!input.includes('%') && !(plus && input.includes('+'))) return input;
  const whole = decodeWhole(input, plus);
  if (whole !== undefined) return whole;
  let out = '';
  let bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    const byte = escapedByte(input, i);
    if (byte >= 0) {
      bytes.push(byte);
      i += 2;
      continue;
    }
    if (bytes.length) out += utf8.decode(new Uint8Array(bytes));
    bytes = [];
    out += plus && input.charCodeAt(i) === 43 /* + */ ? ' ' : input[i];
  }
  if (bytes.length) out += utf8.decode(new Uint8Array(bytes));
  return out;
}

/** Percent-decodes until the value stops changing, at most `rounds` times. */
export function percentDecodeDeep(input: string, rounds = 3): string {
  let value = input;
  for (let i = 0; i < rounds; i++) {
    const next = percentDecode(value);
    if (next === value) break;
    value = next;
  }
  return value;
}
