import { MASK, maskSecrets } from '@pengesa/core';
import { maskEmails } from './email.ts';

// Events are already redacted for log drains (D5). A model provider is a
// third party too, and events are kept for weeks, so this pass goes further:
// emails, credentials passed in query strings, and long opaque strings that
// are more likely a token than an attack.
const QUERY_SECRET =
  /([?&;](?:[\w.-]*(?:token|key|secret|pass(?:word)?|auth|session|sig(?:nature)?|code|jwt)[\w.-]*)=)[^&#\s]*/gi;
const OPAQUE = /\b[A-Za-z0-9_-]{40,}\b/g;

/** `text` with secrets, emails and token-like strings replaced. */
export function scrub(text: string, nameOf?: (email: string) => string): string {
  return maskEmails(maskSecrets(text), nameOf)
    .replace(QUERY_SECRET, `$1${MASK}`)
    .replace(OPAQUE, '[token]');
}
