import type { QueryValues } from '@pengesa/core';

/**
 * The values of a query that has none. One shared list, so a query passed
 * on from a pool to its client is seen as the same call and checked once.
 */
export const NO_VALUES: readonly unknown[] = Object.freeze([]);

function asValues(value: unknown): QueryValues {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') return value as Record<string, unknown>;
  return undefined;
}

/**
 * The values of `query(text, values)` or `query({ text, values })`, the
 * shape of `pg` and `mysql2`. A single value that is not a list stands for
 * a list of one, as `mysql2` reads it.
 */
export function callValues(args: readonly unknown[]): QueryValues {
  const second = args[1];
  if (second !== undefined && second !== null && typeof second !== 'function')
    return asValues(second) ?? [second];
  return asValues((args[0] as { values?: unknown } | null | undefined)?.values) ?? NO_VALUES;
}

const PLAIN = new Set(['string', 'number', 'bigint', 'boolean', 'undefined']);

/**
 * The values of a postgres.js query, in the order of its `$n`. Undefined
 * when an argument is a fragment or a helper, which adds SQL or several
 * parameters and moves the numbering.
 */
export function templateValues(args: unknown): QueryValues {
  if (!Array.isArray(args)) return undefined;
  const plain = args.every((v) => v === null || v instanceof Date || PLAIN.has(typeof v));
  return plain ? args : undefined;
}
