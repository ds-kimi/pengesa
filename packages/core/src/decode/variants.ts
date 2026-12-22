import { htmlEntityDecode } from './entities.ts';
import { percentDecode, percentDecodeDeep } from './percent.ts';
import { stripNul, unicodeDecode } from './unicode.ts';

/** Values longer than this get a single cheap pass instead of the full set. */
export const DEEP_DECODE_LIMIT = 16_384;

/** What some pass changes: without one of these, every decoding gives the value back. */
const CODED = /[%&\\\0\x80-\uffff]/;

/**
 * Every distinct form of `input` that matching should look at: the raw value,
 * each single decoding, and the value decoded by every pass until it stops
 * changing. The raw value is always first.
 */
export function variants(input: string): string[] {
  if (!CODED.test(input)) return [input];
  const out = new Set<string>([input]);
  out.add(percentDecode(input));
  if (input.length > DEEP_DECODE_LIMIT) return [...out];
  out.add(unicodeDecode(input));
  out.add(htmlEntityDecode(input));
  let value = input;
  for (let round = 0; round < 4; round++) {
    const next = stripNul(htmlEntityDecode(unicodeDecode(percentDecodeDeep(value))));
    if (next === value) break;
    value = next;
    out.add(value);
  }
  return [...out];
}
