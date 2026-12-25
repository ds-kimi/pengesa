import { AsyncResource } from 'node:async_hooks';
import { getRuntime } from '../../../runtime/runtime.ts';
import { isOwnQuery } from '../../../tenant/protection/ask/own.ts';
import { notePool } from '../../../tenant/protection/note/database.ts';
import { type Watched, watchSetting } from '../../../tenant/setting/watch.ts';
import { callValues } from '../../../tenant/values.ts';
import { type AnyMethod, mark } from '../../patched.ts';
import { checkSql } from '../../sql.ts';
import { backslashEscapes } from './settings.ts';
import { keepQuery, queryText } from './submittable.ts';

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

/** A `pg` pool has `connect` and counts its clients; a client does not. */
export function isPool(db: unknown): boolean {
  const { connect, totalCount } = (db ?? {}) as { connect?: unknown; totalCount?: unknown };
  return typeof connect === 'function' && typeof totalCount === 'number';
}

/** What a client is told about the tenant. A pool hands its query over to a client. */
function watch(target: unknown, hook: string, args: unknown[]): Watched | undefined {
  if (!getRuntime()?.config.tenant?.setting || isPool(target)) return undefined;
  const [first] = args;
  const sql = queryText(first);
  // A `pg-query-stream` keeps its values with its text, in its cursor.
  const own = typeof first === 'string' || (first as { text?: unknown } | null)?.text === sql;
  const values = own ? callValues(args) : undefined;
  return watchSetting(target, { sql, values, backslashEscapes: backslashEscapes(target), hook });
}

/**
 * Wraps a `query` method so the SQL is checked before the driver runs it,
 * and what the driver calls back stays in the request.
 * `seen` records a call through this copy of the driver.
 */
export function wrapQuery(original: AnyMethod, hook: string, seen?: () => void): AnyMethod {
  return mark(function query(this: unknown, ...args: unknown[]) {
    if (isOwnQuery(args[0])) return original.apply(this, args);
    seen?.();
    const text = queryText(args[0]);
    const options = { dialect: 'postgres', backslashEscapes: backslashEscapes(this) } as const;
    const blocked = text === undefined ? text : checkSql(text, hook, options, callValues(args));
    if (blocked) return refuse(blocked, args);
    const watched = watch(this, hook, args);
    if (watched?.refused) return refuse(watched.refused, args);
    const kept = keepQuery(args);
    return watched ? watched.send(original, this, kept) : original.apply(this, kept);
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
            notePool(client, this);
            onClient(client);
            return client;
          });
    }
    const bound = AsyncResource.bind(callback as AnyMethod);
    return original.call(this, (error: unknown, client: unknown, ...rest: unknown[]) => {
      if (client) {
        notePool(client, this);
        onClient(client);
      }
      return bound(error, client, ...rest);
    });
  });
}
