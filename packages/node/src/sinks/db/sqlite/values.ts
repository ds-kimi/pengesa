import type { QueryValues } from '@pengesa/core';
import { NO_VALUES } from '../../../tenant/values.ts';
import { type AnyMethod, standIn } from '../../patched.ts';

// better-sqlite3 has no property that tells what `bind()` fixed.
const BOUND: unique symbol = Symbol.for('pengesa.sqlite.bound') as never;

const isNames = (arg: unknown): arg is Record<string, unknown> =>
  typeof arg === 'object' && arg !== null && !Array.isArray(arg) && !ArrayBuffer.isView(arg);

/**
 * The values given to `run(...)`: one list, one object of names, or each on
 * its own. An object next to other values names some of them, and the others
 * are numbered from 1. With none, those fixed earlier with `bind()`.
 */
export function valuesOf(statement: object, args: readonly unknown[]): QueryValues {
  if (!args.length) return (statement as { [BOUND]?: QueryValues })[BOUND] ?? NO_VALUES;
  const list = args.filter((arg) => !isNames(arg)).flat();
  const names = args.filter(isNames);
  if (!names.length) return list;
  return Object.assign({}, ...list.map((value, i) => ({ [i + 1]: value })), ...names);
}

/** Wraps `bind()` of better-sqlite3, after which a statement runs with no values of its own. */
export function wrapBind(original: AnyMethod): AnyMethod {
  return standIn(function bind(this: object, ...args: unknown[]) {
    const made = original.apply(this, args);
    Object.defineProperty(this, BOUND, { value: valuesOf(this, args), configurable: true });
    return made;
  }, original);
}
