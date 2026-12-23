import type { Candidate } from '../candidates.ts';
import { finderOf } from '../occurrences/finder.ts';
import { newBudget } from '../occurrences/offsets.ts';
import { tokenizeMysql } from './mysql/tokenize.ts';
import { tokenizePostgres } from './postgres/tokenize.ts';
import { tokenizeSqlite } from './sqlite/tokenize.ts';
import { betweenStrings } from './structure/moved/between.ts';
import { swallowedClause } from './structure/moved/swallowed.ts';
import { prepare, presentIn } from './structure/present.ts';
import type { Token, TokenizeOptions } from './token.ts';
import { checkValue } from './value.ts';

export type SqlDialect = 'postgres' | 'mysql' | 'sqlite';

export interface SqlInjection {
  reason: string;
  candidate: Candidate;
}

export interface SqlCheckOptions {
  dialect?: SqlDialect | undefined;
  /**
   * How the server reads a backslash in a plain `'...'` string: true when it
   * escapes the next character, false when it is an ordinary character.
   *
   * Postgres (`standard_conforming_strings` off means true): leave it out
   * when the setting is not known, and a query that holds a backslash is
   * read both ways; either reading is enough to report.
   *
   * MySQL (`NO_BACKSLASH_ESCAPES` means false): left out, it is taken as
   * true, the server default. Reading both ways would report every
   * apostrophe the driver escaped as `\'`, which is how MySQL drivers
   * escape. SQLite has no such setting and ignores this.
   */
  backslashEscapes?: boolean | undefined;
  /** MySQL only: true when the SQL mode holds `ANSI_QUOTES`. Default false. */
  ansiQuotes?: boolean | undefined;
}

const TOKENIZERS: Record<SqlDialect, (sql: string, options?: TokenizeOptions) => Token[]> = {
  postgres: tokenizePostgres,
  mysql: tokenizeMysql,
  sqlite: tokenizeSqlite,
};

/**
 * The ways the server may read the query: one, unless the dialect is
 * Postgres, the backslash setting is not known and the query holds a
 * backslash.
 */
export function readings(sql: string, options: SqlCheckOptions): Token[][] {
  const dialect = options.dialect ?? 'postgres';
  const tokenize = TOKENIZERS[dialect];
  const ansiQuotes = options.ansiQuotes === true;
  const known = options.backslashEscapes ?? (dialect === 'mysql' ? true : undefined);
  if (known !== undefined || !sql.includes('\\')) {
    return [tokenize(sql, { backslashEscapes: known ?? false, ansiQuotes })];
  }
  return [false, true].map((backslashEscapes) => tokenize(sql, { backslashEscapes, ansiQuotes }));
}

/**
 * Looks for a request value that appears in the query, as it is or in an
 * escaped form, and changes the structure of the query. The query is
 * tokenized only when some value that could matter is present.
 */
export function detectSqlInjection(
  sql: string,
  candidates: readonly Candidate[],
  options: SqlCheckOptions = {},
): SqlInjection | undefined {
  const known = prepare(candidates);
  const { moved } = known;
  const find = finderOf(sql);
  const present = presentIn(find, known);
  if (!present.length && !moved) return undefined;
  for (const tokens of readings(sql, options)) {
    const budget = newBudget();
    for (const { candidate, forms } of present) {
      const reason = checkValue(sql, tokens, forms, budget, find);
      if (reason) return { reason, candidate };
    }
    if (!moved) continue;
    const between = betweenStrings(sql, tokens, candidates);
    if (between) return { reason: 'value stands between two SQL strings', candidate: between };
    const swallowed = swallowedClause(sql, tokens, candidates);
    if (swallowed) return { reason: 'value makes an SQL string of a clause', candidate: swallowed };
  }
  return undefined;
}
