// Decoding passes used for matching. Attackers encode payloads so that a
// pattern on the raw string misses them; matching runs on every variant.
// None of these functions throws on malformed input.
export { htmlEntityDecode } from './entities.ts';
export { lenientForms } from './lenient.ts';
export { percentDecode, percentDecodeDeep } from './percent.ts';
export { stripNul, unicodeDecode } from './unicode.ts';
export { DEEP_DECODE_LIMIT, variants } from './variants.ts';
