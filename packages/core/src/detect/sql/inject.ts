import type { Candidate } from '../candidates.ts';
import { newBudget } from '../match.ts';
import { untouchedRun, writtenForms } from './forms.ts';
import { tokenizeMysql } from './mysql/tokenize.ts';
import { tokenizePostgres } from './postgres/tokenize.ts';
import { tokenizeSqlite } from './sqlite/tokenize.ts';
import { betweenStrings, endsInQuote } from './structure/between.ts';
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

const HARMLESS = /^[A-Za-z0-9_]+$/;
const TOKENIZERS: Record<SqlDialect, (sql: string, options?: TokenizeOptions) => Token[]> = {
  postgres: tokenizePostgres,
  mysql: tokenizeMysql,
  sqlite: tokenizeSqlite,
};

/**
 * True for values that can only ever be part of one word or number. A value
 * of one character is left out too: it would match every quote or operator
 * the developer wrote. A lone backslash is the exception, because it has no
 * business in a query at all.
 */
function cannotInject(text: string): boolean {
  return (text.length < 2 && text !== '\\') || HARMLESS.test(text);
}

interface Written {
  probe: string;
  forms: string[];
}

// The escaped forms of a candidate do not depend on the query, and an ORM
// sends dozens of queries per request against the same candidates.
const written = new WeakMap<Candidate, Written>();

function writtenOf(candidate: Candidate): Written {
  let known = written.get(candidate);
  if (!known) {
    known = { probe: untouchedRun(candidate.text), forms: writtenForms(candidate.text) };
    written.set(candidate, known);
  }
  return known;
}

/** The forms of a candidate that the query holds. */
function formsIn(sql: string, candidate: Candidate): string[] {
  if (cannotInject(candidate.text)) return [];
  const { probe, forms } = writtenOf(candidate);
  if (!sql.includes(probe)) return [];
  return forms.filter((form) => sql.includes(form));
}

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
  const present: { candidate: Candidate; forms: string[] }[] = [];
  for (const candidate of candidates) {
    const forms = formsIn(sql, candidate);
    if (forms.length) present.push({ candidate, forms });
  }
  const moved = candidates.some(endsInQuote);
  if (!present.length && !moved) return undefined;
  for (const tokens of readings(sql, options)) {
    const budget = newBudget();
    for (const { candidate, forms } of present) {
      const reason = checkValue(sql, tokens, forms, budget);
      if (reason) return { reason, candidate };
    }
    const candidate = moved ? betweenStrings(sql, tokens, candidates) : undefined;
    if (candidate) return { reason: 'value stands between two SQL strings', candidate };
  }
  return undefined;
}
