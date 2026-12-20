import { splitTop, wrapped } from './lex/groups.ts';
import type { Lexeme } from './lex/lexemes.ts';
import { isName, isPunct, isWord } from './lex/scope.ts';
import { soleValue } from './value.ts';

/** A `column = value` test on the tenant column, as written. */
export interface TenantCondition {
  /** The table or alias in front of the column, when there is one. */
  qualifier: string | undefined;
  value: Lexeme;
}

export interface Conditions {
  found: TenantCondition[];
  /** True when a top-level OR made some test not hold for every row. */
  or: boolean;
}

// Words that end a WHERE or ON clause at its own depth.
const ENDS: ReadonlySet<string> = new Set(
  (
    'where on group order limit returning having window offset for union intersect except ' +
    'join inner left right full cross natural using fetch set straight_join'
  ).split(' '),
);

/** The WHERE clause and the ON clauses of a statement, at the top level only. */
function clauses(lexemes: readonly Lexeme[]): Lexeme[][] {
  const out: Lexeme[][] = [];
  let current: Lexeme[] | undefined;
  let depth = 0;
  for (const lexeme of lexemes) {
    if (isPunct(lexeme, '(')) depth++;
    else if (isPunct(lexeme, ')')) depth--;
    const word = depth === 0 && lexeme.kind === 'word' ? lexeme.text : '';
    if (ENDS.has(word)) {
      current = word === 'where' || word === 'on' ? [] : undefined;
      if (current) out.push(current);
    } else current?.push(lexeme);
  }
  return out;
}

/** A side of `=` that is a column: its parts (`schema.table.column`), or undefined. */
function columnParts(side: readonly Lexeme[]): string[] | undefined {
  const end = side.findIndex((l, i) => isPunct(l, ':') && isPunct(side[i + 1], ':'));
  const bare = end < 0 ? side : side.slice(0, end);
  if (bare.length % 2 === 0) return undefined;
  const ok = bare.every((l, i) => (i % 2 === 0 ? isName(l) : isPunct(l, '.')));
  return ok ? bare.filter((_, i) => i % 2 === 0).map((l) => l.text) : undefined;
}

/** `tenant_id = $1`, `t.tenant_id = 'a'` or `'a' = tenant_id`, with an optional cast. */
function readCondition(part: readonly Lexeme[], column: string): TenantCondition | undefined {
  const eq = part.findIndex((l) => l.kind === 'op' && l.text === '=');
  if (eq < 0) return undefined;
  for (const [left, right] of [
    [part.slice(0, eq), part.slice(eq + 1)],
    [part.slice(eq + 1), part.slice(0, eq)],
  ] as const) {
    const parts = columnParts(left);
    const value = soleValue(right);
    if (parts && value && parts[parts.length - 1] === column)
      return { qualifier: parts[parts.length - 2], value };
  }
  return undefined;
}

/** Adds the tests of a chain of ANDs, entering groups that wrap a whole term. */
function collect(lexemes: readonly Lexeme[], column: string, into: Conditions): void {
  let between = false;
  const terms = splitTop(lexemes, (l) => {
    if (isWord(l, 'between')) between = true;
    if (!isWord(l, 'and')) return false;
    const separates = !between;
    between = false;
    return separates;
  });
  for (const term of terms) {
    if (splitTop(term, (l) => isWord(l, 'or')).length > 1) into.or = true;
    else if (wrapped(term)) collect(term.slice(1, -1), column, into);
    else {
      const found = readCondition(term, column);
      if (found) into.found.push(found);
    }
  }
}

/**
 * The tests on the tenant column that every row a statement touches must
 * pass: the terms of its WHERE clause and of its ON clauses that are joined
 * by AND at the top, including those inside a group that is itself such a
 * term.
 */
export function tenantConditions(lexemes: readonly Lexeme[], column: string): Conditions {
  const into: Conditions = { found: [], or: false };
  for (const clause of clauses(lexemes)) collect(clause, column, into);
  return into;
}
