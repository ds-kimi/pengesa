import { isSensitiveKey, MASK, maskFields, maskSecrets } from './mask.ts';

/** Longest matched value kept in an event. */
export const MAX_VALUE_LENGTH = 200;
/** Masks run on this much of a value: far more than an event shows. */
const MAX_MASKED = 4_096;

/** Cuts `value` to `MAX_VALUE_LENGTH` characters, marking the cut. */
export function truncate(value: string, max: number = MAX_VALUE_LENGTH): string {
  return value.length <= max ? value : `${value.slice(0, max)}…[+${value.length - max}]`;
}

/** What may be logged of a text: secrets masked by shape and by the names in it, then cut. */
export function redactText(text: string, max: number = MAX_VALUE_LENGTH): string {
  const start = maskFields(maskSecrets(text.slice(0, MAX_MASKED)));
  if (text.length <= MAX_MASKED) return truncate(start, max);
  return `${start.slice(0, max)}…[+${text.length - max}]`;
}

/**
 * The form of a matched value that may be logged: masked entirely when it
 * comes from a cookie, a credential header or a field with a sensitive name;
 * otherwise with token shapes masked, then truncated.
 */
export function redactValue(
  source: string | undefined,
  key: string | undefined,
  value: string,
): string {
  if (source === 'cookie' || (key !== undefined && isSensitiveKey(key))) return MASK;
  return redactText(value);
}
