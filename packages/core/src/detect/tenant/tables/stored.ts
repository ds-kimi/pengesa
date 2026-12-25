import { groupEnd } from '../lex/groups.ts';
import type { Lexeme } from '../lex/lexemes.ts';
import { isName, isPunct, isWord } from '../lex/scope.ts';
import type { TableRef } from './name.ts';
import { tableRefs } from './refs.ts';

/** A query named by WITH, and the part of the statement where the name stands for it. */
interface Named {
  name: string;
  from: number;
  to: number;
}

/** Index of the `)` around `at`, or the end of the statement. */
function scopeEnd(lexemes: readonly Lexeme[], at: number): number {
  let depth = 0;
  for (let i = at; i < lexemes.length; i++) {
    if (isPunct(lexemes[i], '(')) depth++;
    else if (isPunct(lexemes[i], ')') && --depth < 0) return i;
  }
  return lexemes.length;
}

/** `name [(columns)] AS [[NOT] MATERIALIZED] (`, for each name of a WITH. */
function namedQueries(lexemes: readonly Lexeme[]): Named[] {
  if (!lexemes.some((l) => isWord(l, 'with'))) return [];
  const recursive = lexemes.some((l) => isWord(l, 'recursive'));
  return lexemes.flatMap((lexeme, i) => {
    const before = lexemes[i - 1];
    const starts = ['with', 'recursive'].some((word) => isWord(before, word));
    if (!isName(lexeme) || !(starts || isPunct(before, ','))) return [];
    let at = isPunct(lexemes[i + 1], '(') ? groupEnd(lexemes, i + 1) + 1 : i + 1;
    if (!isWord(lexemes[at], 'as')) return [];
    while (['as', 'not', 'materialized'].some((word) => isWord(lexemes[at], word))) at++;
    if (!isPunct(lexemes[at], '(')) return [];
    const end = groupEnd(lexemes, at);
    // In its own body the name is still the table, unless it calls itself.
    const from = recursive || end < 0 ? at : end;
    return [{ name: lexeme.text, from, to: scopeEnd(lexemes, Math.max(end + 1, at + 1)) }];
  });
}

function isFunction(lexemes: readonly Lexeme[], { at }: TableRef): boolean {
  let end = at + 1;
  while (isPunct(lexemes[end], '.')) end += 2;
  // `INSERT INTO invoices (id)` has a list of columns there.
  return isPunct(lexemes[end], '(') && !isWord(lexemes[at - 1], 'into');
}

/**
 * The tables a statement names whose rows are stored in the app's schemas: not
 * a function after FROM, not a name given by WITH, not the catalog of Postgres.
 */
export function storedRefs(lexemes: readonly Lexeme[]): TableRef[] {
  const named = namedQueries(lexemes);
  return tableRefs(lexemes).refs.filter((ref) => {
    const { name, path, at } = ref;
    // `FROM (WITH ...)`: a bracket that opens a query, read as one around a name.
    if (isWord(lexemes[at], 'with')) return false;
    if (/^(pg_|information_schema\.)/.test(path) || isFunction(lexemes, ref)) return false;
    return !named.some((q) => q.name === name && path === name && at > q.from && at < q.to);
  });
}
