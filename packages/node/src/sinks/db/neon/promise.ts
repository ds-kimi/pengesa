import type { QueryValues } from '@pengesa/core';
import { type AnyMethod, standIn } from '../../patched.ts';
import { checkSqlOn } from '../classes.ts';

interface Pending {
  queryData?: { query?: unknown; params?: unknown; toParameterizedQuery?: () => unknown };
}

/** The text and values of a query of `neon()`: a template or `sql.query(text, params)`. */
function queryOf(pending: Pending): { query: string; params: QueryValues } | undefined {
  const data = pending.queryData;
  let flat = data as { query?: unknown; params?: unknown } | undefined;
  try {
    if (typeof data?.toParameterizedQuery === 'function')
      flat = data.toParameterizedQuery() as typeof flat;
  } catch {
    // It fails the same way in the driver, which rejects the promise with it.
    return undefined;
  }
  if (typeof flat?.query !== 'string') return undefined;
  return { query: flat.query, params: Array.isArray(flat.params) ? flat.params : undefined };
}

/**
 * The error to raise instead of sending the query. Nothing is remembered: it
 * is sent each time it is awaited, and one kept in a constant is awaited by
 * other requests, for other tenants.
 */
export function verdictOf(pending: Pending): Error | undefined {
  const query = queryOf(pending);
  const options = { dialect: 'postgres' } as const;
  return query && checkSqlOn(pending, query.query, options, query.params);
}

/**
 * Wraps `then`, `catch` or `finally` of the promise `neon()` returns. The
 * query is sent over HTTP each time the promise is awaited, so that is
 * where it is checked; a block settles it as rejected without a request.
 */
export function wrapSettle(original: AnyMethod, method: string): AnyMethod {
  return standIn(function settle(this: Pending, ...args: unknown[]) {
    const blocked = verdictOf(this);
    if (!blocked) return original.apply(this, args);
    const rejected = Promise.reject(blocked) as unknown as Record<string, AnyMethod>;
    return rejected[method]?.apply(rejected, args);
  }, original);
}
