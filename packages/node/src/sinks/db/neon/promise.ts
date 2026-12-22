import type { QueryValues } from '@pengesa/core';
import { type AnyMethod, standIn } from '../../patched.ts';
import { checkSqlOn } from '../classes.ts';

interface Pending {
  queryData?: { query?: unknown; params?: unknown; toParameterizedQuery?: () => unknown };
}

// A query promise can be awaited more than once; it is checked once.
const verdicts = new WeakMap<object, Error | undefined>();

/** The text and values of a query of `neon()`: a template or `sql.query(text, params)`. */
function queryOf(pending: Pending): { query: string; params: QueryValues } | undefined {
  const data = pending.queryData;
  const flat = (
    typeof data?.toParameterizedQuery === 'function' ? data.toParameterizedQuery() : data
  ) as { query?: unknown; params?: unknown } | undefined;
  if (typeof flat?.query !== 'string') return undefined;
  return { query: flat.query, params: Array.isArray(flat.params) ? flat.params : undefined };
}

export function verdictOf(pending: Pending): Error | undefined {
  if (verdicts.has(pending)) return verdicts.get(pending);
  const query = queryOf(pending);
  const options = { dialect: 'postgres' } as const;
  const blocked = query && checkSqlOn(pending, query.query, options, query.params);
  verdicts.set(pending, blocked);
  return blocked;
}

/**
 * Wraps `then`, `catch` or `finally` of the promise `neon()` returns. The
 * query is sent over HTTP the first time the promise is awaited, so that
 * is where it is checked; a block settles it as rejected without a request.
 */
export function wrapSettle(original: AnyMethod, method: string): AnyMethod {
  return standIn(function settle(this: Pending, ...args: unknown[]) {
    const blocked = verdictOf(this);
    if (!blocked) return original.apply(this, args);
    const rejected = Promise.reject(blocked) as unknown as Record<string, AnyMethod>;
    return rejected[method]?.apply(rejected, args);
  }, original);
}
