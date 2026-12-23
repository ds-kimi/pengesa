import type { QueryValues, SqlDialect } from '@pengesa/core';

/** What `_request` of a Prisma client is given for one call. */
export interface PrismaCall {
  model?: unknown;
  action?: unknown;
  clientMethod?: unknown;
  args?: unknown;
}

export interface RawQuery {
  sql: string;
  values: QueryValues;
}

const RAW = new Set<unknown>(['queryRaw', 'executeRaw']);

/** The text of a tagged template as Prisma sends it: each value stands as a placeholder. */
function joined(strings: readonly unknown[], dialect: SqlDialect): string {
  const mark = (i: number) => (dialect === 'postgres' ? `$${i}` : '?');
  return strings.map((text, i) => (i ? mark(i) : '') + String(text)).join('');
}

/**
 * The query of a raw call, or undefined for any other call. `$queryRawUnsafe`
 * hands over a list, the text first; `$queryRaw` the pieces of its template,
 * where `Prisma.raw()` and nested `Prisma.sql` are already written in; a
 * query of TypedSQL its text.
 */
export function rawQuery(call: PrismaCall, dialect: SqlDialect): RawQuery | undefined {
  if (!RAW.has(call.action)) return undefined;
  const { args } = call;
  if (Array.isArray(args))
    return typeof args[0] === 'string' ? { sql: args[0], values: args.slice(1) } : undefined;
  const { strings, sql, values } = (args ?? {}) as Record<string, unknown>;
  const list = Array.isArray(values) ? values : [];
  if (Array.isArray(strings)) return { sql: joined(strings, dialect), values: list };
  return typeof sql === 'string' ? { sql, values: list } : undefined;
}

const DOCUMENTS = new Set<unknown>(['runCommandRaw', 'findRaw', 'aggregateRaw']);

/** The command, filter or pipeline of a raw call on MongoDB, else undefined. */
export function rawDocuments(call: PrismaCall): object[] | undefined {
  if (!DOCUMENTS.has(call.action) || !call.args || typeof call.args !== 'object') return undefined;
  return [call.args];
}
