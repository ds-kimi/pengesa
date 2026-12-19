import { AsyncResource } from 'node:async_hooks';
import { checkSql } from '../sql.ts';
import { backslashEscapes } from './settings.ts';

export const PATCHED: unique symbol = Symbol.for('pengesa.patched') as never;

/** A driver method, whatever its signature. */
export type AnyMethod = (...args: unknown[]) => unknown;

/** The SQL text of the first argument of `query()`: a string or `{ text }`. */
export function queryText(first: unknown): string | undefined {
  if (typeof first === 'string') return first;
  const text = (first as { text?: unknown } | null | undefined)?.text;
  return typeof text === 'string' ? text : undefined;
}

/**
 * Hands a block to the caller the way the driver reports its own errors:
 * through the callback when there is one, by throwing for a submittable
 * query object, and as a rejected promise otherwise.
 */
function refuse(error: Error, args: unknown[]): unknown {
  const callback = args[args.length - 1];
  if (typeof callback === 'function') {
    process.nextTick(callback as (error: Error) => void, error);
    return undefined;
  }
  if (typeof (args[0] as { submit?: unknown } | null)?.submit === 'function') throw error;
  return Promise.reject(error);
}

/** Marks a wrapper so the same method is never wrapped twice. */
export function mark<T extends AnyMethod>(wrapped: T): T {
  Object.defineProperty(wrapped, PATCHED, { value: true });
  return wrapped;
}

/** Wraps a `query` method so the SQL is checked before the driver runs it. */
export function wrapQuery(original: AnyMethod, hook: string): AnyMethod {
  return mark(function query(this: unknown, ...args: unknown[]) {
    const text = queryText(args[0]);
    if (text === undefined) return original.apply(this, args);
    const options = { dialect: 'postgres', backslashEscapes: backslashEscapes(this) } as const;
    const blocked = checkSql(text, hook, options);
    return blocked ? refuse(blocked, args) : original.apply(this, args);
  });
}

/**
 * Wraps a pool's `connect` so a callback keeps the context of the request
 * that asked for the client. Without it, a callback that waited in the
 * pool's queue runs in the context of whichever request released a client.
 */
export function wrapConnect(original: AnyMethod, onClient: (client: unknown) => void): AnyMethod {
  return mark(function connect(this: unknown, callback?: unknown) {
    if (typeof callback !== 'function') {
      const result = original.call(this) as Promise<unknown>;
      return typeof result?.then !== 'function'
        ? result
        : result.then((client) => {
            onClient(client);
            return client;
          });
    }
    const bound = AsyncResource.bind(callback as AnyMethod);
    return original.call(this, (error: unknown, client: unknown, ...rest: unknown[]) => {
      if (client) onClient(client);
      return bound(error, client, ...rest);
    });
  });
}
