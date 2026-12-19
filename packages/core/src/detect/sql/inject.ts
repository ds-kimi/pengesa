import type { Candidate } from '../candidates.ts';
import { structureChange } from './occurrence.ts';
import { tokenizePostgres } from './postgres/tokenize.ts';
import type { Token, TokenizeOptions } from './token.ts';

export type SqlDialect = 'postgres';

export interface SqlInjection {
  reason: string;
  candidate: Candidate;
}

/** Occurrences of one value looked at per query; more are not examined. */
const MAX_OCCURRENCES = 32;
const HARMLESS = /^[A-Za-z0-9_]+$/;
const TOKENIZERS: Record<SqlDialect, (sql: string, options?: TokenizeOptions) => Token[]> = {
  postgres: tokenizePostgres,
};

/** True for values that can only ever be part of one word or number. */
function cannotInject(text: string): boolean {
  return (text.length < 2 && text !== '\\') || HARMLESS.test(text);
}

/** Bounds of an occurrence without its leading and trailing whitespace. */
function trimmed(sql: string, from: number, length: number): [number, number] {
  let start = from;
  let end = from + length;
  while (start < end && /\s/.test(sql[start] as string)) start++;
  while (end > start && /\s/.test(sql[end - 1] as string)) end--;
  return [start, end];
}

function checkValue(sql: string, tokens: readonly Token[], text: string): string | undefined {
  let from = sql.indexOf(text);
  for (let n = 0; from >= 0 && n < MAX_OCCURRENCES; n++) {
    const [start, end] = trimmed(sql, from, text.length);
    const reason = structureChange(sql, tokens, start, end);
    if (reason) return reason;
    from = sql.indexOf(text, from + 1);
  }
  return undefined;
}

/**
 * Looks for a request value that appears in the query and changes its
 * structure. The query is tokenized only when some value that could matter
 * is present. When one of those values contains a backslash, the query is
 * also read the way Postgres reads it with `standard_conforming_strings`
 * off, and either reading is enough to report.
 */
export function detectSqlInjection(
  sql: string,
  candidates: readonly Candidate[],
  dialect: SqlDialect = 'postgres',
): SqlInjection | undefined {
  const present = candidates.filter((c) => !cannotInject(c.text) && sql.includes(c.text));
  if (!present.length) return undefined;
  const tokenize = TOKENIZERS[dialect];
  const readings = [tokenize(sql)];
  if (present.some((c) => c.text.includes('\\'))) {
    readings.push(tokenize(sql, { backslashEscapes: true }));
  }
  for (const tokens of readings) {
    for (const candidate of present) {
      const reason = checkValue(sql, tokens, candidate.text);
      if (reason) return { reason, candidate };
    }
  }
  return undefined;
}
