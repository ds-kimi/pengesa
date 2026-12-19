import type { UserValue } from '../../request/body/types.ts';

// Prototype pollution: a key that makes a merge, a deep set or a query
// string parser write to `Object.prototype` instead of the object in hand.

const PROTO = '__proto__';

/** A key cut into its parts: `a.b`, `a[b]` and `a[b][c]` all nest. */
export function keyParts(key: string): string[] {
  return key.split(/[.[\]]+/).filter((part) => part !== '');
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
  const value = values.find((v) => reaches(v.key) || reaches(v.value));
  return value ? { reason, value } : undefined;
}
