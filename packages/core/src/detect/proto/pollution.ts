import { percentDecodeDeep } from '../../decode/percent.ts';
import type { UserValue } from '../../request/body/types.ts';
import { transforms } from '../transforms.ts';

// Prototype pollution: a key that makes a merge, a deep set or a query
// string parser write to `Object.prototype` instead of the object in hand.

const PROTO = '__proto__';

/**
 * A key cut into its parts: `a.b`, `a[b]`, `a["b"]` and the JSON pointer
 * `/a/b` all nest. Spaces around a part are dropped, as path helpers that
 * trim would drop them.
 */
export function keyParts(key: string): string[] {
  return key
    .split(/[.[\]/]+/)
    .map((part) => part.trim().replace(/^["']|["']$/g, ''))
    .filter((part) => part !== '');
}

/** Why a sequence of keys reaches a prototype; undefined when it does not. */
export function pollutingPath(parts: readonly string[]): string | undefined {
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] === PROTO) return 'key path goes through __proto__';
    if (parts[i] === 'constructor' && parts[i + 1] === 'prototype')
      return 'key path goes through constructor.prototype';
  }
  return undefined;
}

/**
 * Says whether the name of a request field reaches a prototype, and why.
 * Only names are looked at: the text `__proto__` inside a field's content
 * writes nowhere. Request layer: a match flags the request.
 */
export function looksLikePrototypePollution(value: UserValue): string | undefined {
  if (!value.key.includes(PROTO) && !value.key.includes('prototype')) return undefined;
  return pollutingPath(keyParts(value.key));
}

/**
 * Sink entry: `path` is the key path about to be written by a deep set or
 * a merge. Reports when it reaches a prototype and the request holds that
 * route, as a field name or as the content of a field (`?path=__proto__.x`
 * handed to a deep set).
 */
export function detectPrototypePollution(
  path: readonly string[],
  values: readonly UserValue[],
): { reason: string; value: UserValue } | undefined {
  const reason = pollutingPath(path);
  if (!reason) return undefined;
  const reaches = (text: string) => pollutingPath(keyParts(text)) !== undefined;
  // Only run for a path that already reaches a prototype, so the decoded
  // forms of every value can be afforded here.
  const value = values.find(
    (v) => reaches(percentDecodeDeep(v.key)) || transforms(v.value).some(reaches),
  );
  return value ? { reason, value } : undefined;
}
