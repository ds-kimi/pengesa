import type { DetectorRequest } from '../../types.ts';
import { refuse } from '../options.ts';

/** `'params.id'`, `'body.order.coupon'`, or a function that reads the request. */
export type SequenceKey = string | ((request: DetectorRequest) => unknown);

const PLACES = ['params', 'query', 'body', 'headers', 'cookies'] as const;

/** `coupon[]` and `coupon[0]` are `coupon`; `order[coupon]` is `order.coupon`. */
function spelled(name: string): string {
  const list = name.replace(/(?:\[\d*\])+$/, '');
  return list
    .split(/[[\].]+/)
    .filter(Boolean)
    .join('.');
}

/**
 * What `path` leads to, one own property at a time, and under the names a
 * form gives the same field: the application reads both alike.
 */
function follow(from: unknown, path: readonly string[]): unknown[] {
  const found: unknown[] = [];
  let value = from;
  for (const [at, name] of path.entries()) {
    if (typeof value !== 'object' || value === null) return found;
    const rest = path.slice(at).join('.');
    for (const [key, held] of Object.entries(value))
      if (key !== name && key.includes(name) && spelled(key) === rest) found.push(held);
    if (!Object.hasOwn(value, name)) return found;
    value = (value as Record<string, unknown>)[name];
  }
  return [...found, value];
}

function reader(id: string, key: SequenceKey): (request: DetectorRequest) => unknown {
  if (typeof key === 'function') return key;
  const [first, ...given] = typeof key === 'string' ? key.split('.') : [];
  // Header names arrive in lower case, however they were sent.
  const path = first === 'headers' ? given.map((name) => name.toLowerCase()) : given;
  const place = PLACES.find((name) => name === first);
  if (!place || !path.length || path.includes(''))
    refuse(id, 'key must be a function or a path like "params.id" or "body.coupon"');
  return (request) => follow(request[place], path);
}

/** Not all of them: a client chooses the depth. */
const NESTED = 5;

const PLAIN: ReadonlySet<string> = new Set(['string', 'number', 'boolean', 'bigint']);

// Accents and invisible characters: MySQL finds `SAVE10` with `SÁVE10`.
const IGNORED = /[\u0300-\u036f\p{Cf}\p{Cc}]/gu;

/**
 * Compiles `key` to the values of a request it stands for: several when a
 * list is sent, none for an object. Spelled one way, so that `Sáve10 ` is
 * `save10` again.
 */
export function valuesAt(id: string, key: SequenceKey): (request: DetectorRequest) => string[] {
  const read = reader(id, key);
  return (request) =>
    [read(request)]
      // A list in a list with one value is that value to `==` and to a template.
      .flat(NESTED)
      .filter((value) => PLAIN.has(typeof value))
      .map((value) => String(value).normalize('NFKD').replace(IGNORED, '').trim().toLowerCase());
}
