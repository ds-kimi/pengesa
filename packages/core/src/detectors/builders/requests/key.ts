import type { DetectorRequest } from '../../types.ts';
import { refuse } from '../options.ts';

/** `'params.id'`, `'body.order.coupon'`, or a function that reads the request. */
export type SequenceKey = string | ((request: DetectorRequest) => unknown);

const PLACES = ['params', 'query', 'body', 'headers', 'cookies'] as const;

/** Reads `path` one own property at a time. */
function follow(from: unknown, path: readonly string[]): unknown {
  let value = from;
  for (const name of path) {
    if (typeof value !== 'object' || value === null || !Object.hasOwn(value, name))
      return undefined;
    value = (value as Record<string, unknown>)[name];
  }
  return value;
}

function reader(id: string, key: SequenceKey): (request: DetectorRequest) => unknown {
  if (typeof key === 'function') return key;
  const [first, ...path] = typeof key === 'string' ? key.split('.') : [];
  const place = PLACES.find((name) => name === first);
  if (!place || !path.length || path.includes(''))
    refuse(id, 'key must be a function or a path like "params.id" or "body.coupon"');
  return (request) => follow(request[place], path);
}

const PLAIN: ReadonlySet<string> = new Set(['string', 'number', 'boolean', 'bigint']);

/**
 * Compiles `key` to the values of a request it stands for: several when a
 * list is sent, none for an object. Spelled one way, so that `Save10 ` is
 * `save10` again.
 */
export function valuesAt(id: string, key: SequenceKey): (request: DetectorRequest) => string[] {
  const read = reader(id, key);
  return (request) =>
    [read(request)]
      .flat()
      .filter((value) => PLAIN.has(typeof value))
      .map((value) => String(value).normalize('NFKC').trim().toLowerCase());
}
