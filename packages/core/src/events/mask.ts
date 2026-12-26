// Events go to log drains and third parties, so they never carry secrets
// (D5). They are found by the name of their field and by their shape.

export const MASK = '[redacted]';

const SENSITIVE_KEY =
  /pass(?:word|wd|phrase)?|pwd|secret|token|credential|api[-_]?key|auth|session|cookie|csrf|xsrf|jwt|bearer|private[-_]?key|credit|card[-_]?(?:number|no)|cvv|cvc|ssn|otp|pin$/i;

const SECRET_SHAPES: readonly RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /\bBasic\s+[A-Za-z0-9+/=]{8,}/gi,
  /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{8,}/g,
  /\b(?:ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]{16,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
];
/**
 * A JWT. The two dots are looked for once, from the start of the text around
 * it: from each `eyJ`, a path of 16 kB of them took a fifth of a second.
 */
const JWT = /(?<![\w-])(?=[\w-]+\.[\w-]{5,}\.)([\w-]*?)\beyJ[\w-]{5,}\.[\w-]{5,}\.[\w-]*/g;
/** The name and password in an address; a password may hold an `@`. */
const URL_LOGIN = /(:\/\/)[^/\s:@]*:[^/\s?#]*@/g;

/** What a secret stands behind, and how far it goes from there. */
interface Fields {
  name: RegExp;
  value: RegExp;
}

/**
 * The name of a field inside a text: a form (`user[password]=` too), JSON, a cookie, a line of a log.
 * In JSON that is a text in other JSON, a value ends at a quote with as many `\` as it began with.
 */
const IN_TEXT: Fields = {
  name: /([\w-]{1,64})(?:\]|%5D)?\\{0,7}["']?\s{0,8}[:=]\s{0,8}/gi,
  value: /"(?:[^"\\]|\\.)*"?|(\\{1,7})"[\s\S]*?(?:(?<!\\)\1"|$)|[^\s&;,}]+/y,
};
/** The same in a path, `;jsessionid=x`. No `:`, which `/v1/tokens:revoke` has for an action. */
const IN_PATH: Fields = { name: /([\w-]{1,64})=/g, value: /[^/;&]+/y };

/** The shape of a query holds `?` for its data, and is pasted into `onlyQueries` from an event. */
const PLACEHOLDER = /^[(?)]+$/;

/** True when a field with this name likely holds a credential. */
export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY.test(key);
}

/** Replaces anything shaped like a token, a key or a login inside `value`. */
export function maskSecrets(value: string): string {
  let out = value.replace(JWT, `$1${MASK}`).replace(URL_LOGIN, `$1${MASK}@`);
  for (const shape of SECRET_SHAPES) out = out.replace(shape, MASK);
  return out;
}

/**
 * Replaces the values of the fields in `text`, or in a path, whose name says
 * that they are secret. The value of any other is searched too: it can be an
 * object, or a text, with a secret inside.
 */
export function maskFields(text: string, isPath = false): string {
  const { name, value } = isPath ? IN_PATH : IN_TEXT;
  let out = '';
  let from = 0;
  for (const found of text.matchAll(name)) {
    if (found.index < from || !isSensitiveKey(found[1] as string)) continue;
    value.lastIndex = found.index + found[0].length;
    const start = value.lastIndex;
    const secret = value.exec(text)?.[0];
    if (!secret || PLACEHOLDER.test(secret)) continue;
    out += text.slice(from, start) + MASK;
    from = start + secret.length;
  }
  return out + text.slice(from);
}
