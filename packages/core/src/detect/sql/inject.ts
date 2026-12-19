import type { Candidate } from '../candidates.ts';
import { untouchedRun, writtenForms } from './forms.ts';
import { tokenizePostgres } from './postgres/tokenize.ts';
import type { Token, TokenizeOptions } from './token.ts';
import { checkValue } from './value.ts';

export type SqlDialect = 'postgres';

export interface SqlInjection {
  reason: string;
  candidate: Candidate;
}

export interface SqlCheckOptions {
  dialect?: SqlDialect;
  /**
   * How the server reads a backslash in a plain `'...'` string: true when it
   * escapes the next character (Postgres with `standard_conforming_strings`
   * off), false when it is an ordinary character. Leave it out when the
   * setting is not known: a query that holds a backslash is then read both
   * ways and either reading is enough to report.
   */
  backslashEscapes?: boolean | undefined;
}

const HARMLESS = /^[A-Za-z0-9_]+$/;
const TOKENIZERS: Record<SqlDialect, (sql: string, options?: TokenizeOptions) => Token[]> = {
  postgres: tokenizePostgres,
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

function readings(sql: string, options: SqlCheckOptions): Token[][] {
  const tokenize = TOKENIZERS[options.dialect ?? 'postgres'];
  if (options.backslashEscapes !== undefined) {
    return [tokenize(sql, { backslashEscapes: options.backslashEscapes })];
  }
  const standard = tokenize(sql);
  return sql.includes('\\') ? [standard, tokenize(sql, { backslashEscapes: true })] : [standard];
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
  if (!present.length) return undefined;
  for (const tokens of readings(sql, options)) {
    for (const { candidate, forms } of present) {
      const reason = checkValue(sql, tokens, forms);
      if (reason) return { reason, candidate };
    }
  }
  return undefined;
}
