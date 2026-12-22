import { base64Texts } from '../detect/base64/text.ts';
import type { UserValue } from './body/types.ts';

/** `user:password` of a `Basic` header, whole and in its two parts, as `Buffer.from` reads it. */
function basicParts(token: string): string[] {
  const { texts, asIs } = base64Texts(token);
  return [...texts, ...asIs].flatMap((text) => {
    const colon = text.indexOf(':');
    return colon < 0 ? [text] : [text, text.slice(0, colon), text.slice(colon + 1)];
  });
}

/**
 * What an application takes out of an `Authorization` header: an API key
 * looked up in a table, the user of `Basic`, the `kid` of a token that is not
 * verified yet, a parameter of `Digest`. Any client can write one.
 *
 * They are for the sinks alone. The rules of the request layer do not read
 * credentials, and an event masks them by the name of the header.
 */
export function credentialValues(header: string | undefined, key = 'authorization'): UserValue[] {
  if (!header) return [];
  const [, scheme = '', token = ''] = /^\s*(\S+)\s+(.*)$/s.exec(header) ?? [];
  const texts = [header, token];
  if (/^basic$/i.test(scheme)) texts.push(...basicParts(token));
  // The head and the claims of a JWT: base64 of JSON, which is looked into like any value.
  if (token.startsWith('eyJ')) texts.push(...token.split('.', 2));
  for (const [, value] of token.matchAll(/="([^"]*)"/g)) texts.push(value as string);
  return [...new Set(texts)].filter(Boolean).map((value) => ({ source: 'header', key, value }));
}
