import { isSensitiveKey, MASK, maskSecrets } from '@pengesa/core';
import { maskEmails } from './email.ts';

// Events are already redacted for log drains (D5). A model provider is a
// third party too, and events are kept for weeks, so this pass goes further:
// emails, credentials passed in query strings, and long opaque strings that
// are more likely a token than an attack.
// A name is read once, from what comes before it to its `=`.
const QUERY_FIELD = /((?:^|[?&;\s])([\w.[\]%-]+)=)[^&#\s]*/g;
const QUERY_SECRET = /key|pwd|sig(?:nature)?|code/i;
/** The same in JSON, which the text of an error or a header can repeat. */
const JSON_FIELD = /("([\w-]{1,64})"\s{0,8}:\s{0,8})"(?:[^"\\]|\\.)*"?/g;
/**
 * The same in JSON that is itself a text of JSON, where each quote has a
 * backslash. A quote of the value has three, and does not end it.
 */
const INNER_FIELD =
  /(\\"([\w-]{1,64})\\"\s{0,8}:\s{0,8})\\"(?:[^"\\]|\\\\(?:\\[\s\S]|[^"\\])|\\[^"\\])*(?:\\")?/g;
/** A PIN or a password of digits. `"code": 500` is no secret, so fewer names count. */
const NUMBER_FIELD = /("([\w-]{1,64})\\?"\s{0,8}:\s{0,8})-?\d[\d.]*/g;
/** The name and password of an address, which an outbound call can hold; a password may have an `@`. */
const URL_LOGIN = /(:\/\/)[^/\s:@]*:[^/\s?#]*@/g;
const OPAQUE = /\b(?:[A-Za-z0-9_-]{40,}|[0-9a-f]{32,}|[0-9A-F]{32,})\b/g;
// Keys of well-known services that are shorter than that.
const KEYS = /\b(?:AIza[\w-]{35}|glpat-[\w-]{20,}|xox[a-z]-[\w-]{10,}|sk-[\w-]{16,})/g;

function maskField(all: string, start: string, name: string): string {
  return QUERY_SECRET.test(name) || isSensitiveKey(name) ? `${start}${MASK}` : all;
}

/** `text` with secrets, emails and token-like strings replaced. */
export function scrub(text: string, nameOf?: (email: string) => string): string {
  return maskEmails(maskSecrets(text).replace(URL_LOGIN, `$1${MASK}@`), nameOf)
    .replace(QUERY_FIELD, maskField)
    .replace(JSON_FIELD, maskField)
    .replace(INNER_FIELD, maskField)
    .replace(NUMBER_FIELD, (all, start, name) =>
      /pwd/i.test(name) || isSensitiveKey(name) ? `${start}${MASK}` : all,
    )
    .replace(KEYS, '[token]')
    .replace(OPAQUE, '[token]');
}
