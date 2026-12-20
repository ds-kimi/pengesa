import type { QueryValues } from '@pengesa/core';
import { NO_VALUES } from '../../../tenant/values.ts';
import { type AnyMethod, standIn } from '../../patched.ts';
import { checkSqlOn } from '../classes.ts';

interface Statement {
  sql: string;
  values: QueryValues;
}

/** A statement as `execute` and `batch` take it: text, `{ sql, args }` or `[sql, args]`. */
function statementOf(input: unknown, args?: unknown): Statement | undefined {
  if (typeof input === 'string') return { sql: input, values: (args ?? NO_VALUES) as QueryValues };
  if (Array.isArray(input)) return statementOf(input[0], input[1]);
  const { sql, args: bound } = (input ?? {}) as { sql?: unknown; args?: unknown };
  return typeof sql === 'string' ? { sql, values: (bound ?? NO_VALUES) as QueryValues } : undefined;
}

/** The statements a call sends, by method. */
function statementsOf(method: string, args: unknown[]): Statement[] {
  if (method === 'execute') return [statementOf(args[0], args[1])].filter((s) => s !== undefined);
  if (method === 'executeMultiple') return statementsOf('execute', [args[0], NO_VALUES]);
  const list = Array.isArray(args[0]) ? (args[0] as unknown[]) : [];
  return list.map((one) => statementOf(one)).filter((s) => s !== undefined);
}

/**
 * Wraps a method of a `@libsql/client` client or transaction that sends
 * SQL. Every statement of a batch is checked before any is sent. The API
 * is promise based, so a block is a rejected promise.
 */
export function wrapStatements(original: AnyMethod, method: string): AnyMethod {
  return standIn(function send(this: unknown, ...args: unknown[]) {
    for (const { sql, values } of statementsOf(method, args)) {
      const blocked = checkSqlOn(this, sql, { dialect: 'sqlite' }, values);
      if (blocked) return Promise.reject(blocked);
    }
    return original.apply(this, args);
  }, original);
}
