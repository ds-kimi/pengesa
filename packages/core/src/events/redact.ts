// Events go to log drains and third parties, so they never carry secrets
// (D5). Values are masked by field name and by shape, then truncated.

/** Longest matched value kept in an event. */
export const MAX_VALUE_LENGTH = 200;
export const MASK = '[redacted]';

const SENSITIVE_KEY =
  /pass(?:word|wd|phrase)?|secret|token|api[-_]?key|auth|session|cookie|csrf|xsrf|jwt|bearer|private[-_]?key|credit|card[-_]?(?:number|no)|cvv|cvc|ssn|otp|pin$/i;

const SECRET_SHAPES: readonly RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /\bBasic\s+[A-Za-z0-9+/=]{8,}/gi,
  /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g,
  /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{8,}/g,
  /\b(?:ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]{16,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
];

/** A named field inside a text: a form (`user[password]=` too), JSON, a cookie, a line of a log. */
const FIELD = /([\w-]{1,64})((?:\]|%5D)?["']?\s{0,8}[:=]\s{0,8})("(?:[^"\\]|\\.)*"?|[^\s&;,}]+)/gi;
/** Masks run on this much of a value: far more than an event shows. */
const MAX_MASKED = 4_096;

/** The shape of a query holds `?` for its data, and is pasted into `onlyQueries` from an event. */
const PLACEHOLDER = /^[(?)]+$/;

function maskFields(text: string): string {
  return text.replace(FIELD, (all, name: string, between: string, value: string) =>
    isSensitiveKey(name) && !PLACEHOLDER.test(value) ? `${name}${between}${MASK}` : all,
  );
}

/** True when a field with this name likely holds a credential. */
export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY.test(key);
}

/** Replaces anything shaped like a token or key inside `value`. */
export function maskSecrets(value: string): string {
  let out = value;
  for (const shape of SECRET_SHAPES) out = out.replace(shape, MASK);
  return out;
}

/** Cuts `value` to `MAX_VALUE_LENGTH` characters, marking the cut. */
export function truncate(value: string, max: number = MAX_VALUE_LENGTH): string {
  return value.length <= max ? value : `${value.slice(0, max)}…[+${value.length - max}]`;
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
  const start = maskFields(maskSecrets(value.slice(0, MAX_MASKED)));
  if (value.length <= MAX_MASKED) return truncate(start);
  return `${start.slice(0, MAX_VALUE_LENGTH)}…[+${value.length - MAX_VALUE_LENGTH}]`;
}
