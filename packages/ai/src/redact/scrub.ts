import { MASK, maskSecrets } from '@pengesa/core';
import { maskEmails } from './email.ts';

// Events are already redacted for log drains (D5). A model provider is a
// third party too, and events are kept for weeks, so this pass goes further:
// emails, credentials passed in query strings, and long opaque strings that
// are more likely a token than an attack.
// The name is first seen to end in `=`: a long one that does not would be read
// again from each `key` in it.
const QUERY_SECRET =
  /((?:^|[?&;\s])(?=[\w.-]*=)(?:[\w.-]*(?:token|key|secret|pass(?:word)?|auth|session|sig(?:nature)?|code|jwt)[\w.-]*)=)[^&#\s]*/gi;
const OPAQUE = /\b(?:[A-Za-z0-9_-]{40,}|[0-9a-f]{32,}|[0-9A-F]{32,})\b/g;
// Keys of well-known services that are shorter than that.
const KEYS = /\b(?:AIza[\w-]{35}|glpat-[\w-]{20,}|xox[a-z]-[\w-]{10,}|sk-[\w-]{16,})/g;

/** `text` with secrets, emails and token-like strings replaced. */
export function scrub(text: string, nameOf?: (email: string) => string): string {
  return maskEmails(maskSecrets(text), nameOf)
    .replace(QUERY_SECRET, `$1${MASK}`)
    .replace(KEYS, '[token]')
    .replace(OPAQUE, '[token]');
}
