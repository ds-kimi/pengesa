import { isUnawaited } from '../../../unawaited.ts';
import type { DetectorRequest } from '../../types.ts';
import { refuse } from '../options.ts';
import { oneSpelling } from './text/same.ts';

/** `'params.id'`, `'body.order.coupon'`, or a function that reads the request. */
export type SequenceKey = string | ((request: DetectorRequest) => unknown);

const PLACES = ['params', 'query', 'body', 'headers', 'cookies'] as const;

/**
 * Where the empty or numbered brackets at the end of `name` begin. A loop and
 * no `(?:\[\d*\])+$`: tried again from each bracket, that takes minutes for a
 * name of a megabyte.
 */
function listStart(name: string): number {
  let end = name.length;
  while (name[end - 1] === ']') {
    const open = name.lastIndexOf('[', end - 1);
    if (open === -1 || !/^\d*$/.test(name.slice(open + 1, end - 1))) break;
    end = open;
  }
  return end;
}

/** `coupon[]` and `coupon[0]` are `coupon`; `order[coupon]` is `order.coupon`. */
function spelled(name: string): string {
  return name
    .slice(0, listStart(name))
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

/**
 * Compiles `key` to the values of a request it stands for: several when a
 * list is sent, none for an object. Spelled one way, so that `Sáve10 ` is
 * `save10` again.
 */
export function valuesAt(id: string, key: SequenceKey): (request: DetectorRequest) => string[] {
  const read = reader(id, key);
  return (request) => {
    const found = read(request);
    if (isUnawaited(found)) throw new Error('key gave a promise; it must be synchronous');
    // A list in a list with one value is that value to `==` and to a template.
    const values = [found].flat(NESTED).filter((value) => PLAIN.has(typeof value));
    return values.map((value) => oneSpelling(String(value)));
  };
}
