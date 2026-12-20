import type { QueryValues } from '@pengesa/core';
import { NO_VALUES } from '../../../tenant/values.ts';
import { type AnyMethod, standIn } from '../../patched.ts';
import { checkSqlOn } from '../classes.ts';

type Callback = (this: unknown, error: Error) => void;

/**
 * The values bound by `run(sql, ...params, callback)`: one list or object,
 * or the remaining arguments as a list. `exec` binds none.
 */
function valuesOf(method: string, args: unknown[]): QueryValues {
  if (method === 'exec') return NO_VALUES;
  const rest = args.slice(1).filter((arg) => typeof arg !== 'function');
  const [only] = rest;
  if (rest.length === 1 && only && typeof only === 'object') return only as QueryValues;
  return rest;
}

/**
 * Wraps a method of a `sqlite3` database that takes SQL first. A block
 * goes to the callback, as the driver reports its own errors, and the
 * database is returned so a chain goes on. `prepare` must return a
 * statement, and a call with no callback has nowhere to report: both throw.
 */
export function wrapCall(original: AnyMethod, method: string): AnyMethod {
  return standIn(function call(this: unknown, ...args: unknown[]) {
    if (typeof args[0] !== 'string') return original.apply(this, args);
    const values = valuesOf(method, args);
    const blocked = checkSqlOn(this, args[0], { dialect: 'sqlite' }, values);
    if (!blocked) return original.apply(this, args);
    const callback = args.findLast((arg) => typeof arg === 'function') as Callback | undefined;
    if (!callback || method === 'prepare') throw blocked;
    process.nextTick(() => callback.call(this, blocked));
    return this;
  }, original);
}
