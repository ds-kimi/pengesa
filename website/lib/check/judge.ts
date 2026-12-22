import { buildCandidates } from '../../../packages/core/src/detect/candidates.ts';
import {
  detectSqlInjection,
  readings,
  type SqlCheckOptions,
} from '../../../packages/core/src/detect/sql/inject.ts';
import type { Token } from '../../../packages/core/src/detect/sql/token.ts';
import type { UserValue } from '../../../packages/core/src/request/body/types.ts';
import type { Dialect } from './types.ts';

/**
 * What the package does when a query is sent during a request: every form of every value is
 * looked for in the query. Returns its reason, or undefined when the query passes.
 */
export function judge(
  sql: string,
  values: readonly UserValue[],
  options: SqlCheckOptions,
): string | undefined {
  return detectSqlInjection(sql, buildCandidates(values), options)?.reason;
}

/**
 * A server with its default settings. The `pg` hook learns from the connection that a
 * backslash is an ordinary character; left out, Postgres queries would be read both ways.
 */
export function serverOf(dialect: Dialect): SqlCheckOptions {
  return dialect === 'postgres' ? { dialect, backslashEscapes: false } : { dialect };
}

/** The query cut the way the detector cuts it. */
export function tokensOf(sql: string, dialect: Dialect): Token[] {
  return readings(sql, serverOf(dialect))[0] ?? [];
}
