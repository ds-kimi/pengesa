import { AsyncResource } from 'node:async_hooks';
import { callValues } from '../../../tenant/values.ts';
import { type AnyMethod, mark } from '../../patched.ts';
import { checkSql } from '../../sql.ts';
import { backslashEscapes } from './settings.ts';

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

/**
 * Wraps a `query` method so the SQL is checked before the driver runs it.
 * `seen` records a call through this copy of the driver.
 */
export function wrapQuery(original: AnyMethod, hook: string, seen?: () => void): AnyMethod {
  return mark(function query(this: unknown, ...args: unknown[]) {
    seen?.();
    const text = queryText(args[0]);
    if (text === undefined) return original.apply(this, args);
    const options = { dialect: 'postgres', backslashEscapes: backslashEscapes(this) } as const;
    const blocked = checkSql(text, hook, options, callValues(args));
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
