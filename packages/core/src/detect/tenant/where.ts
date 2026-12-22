import { type Clause, clausesOf } from './lex/clauses.ts';
import { groupEnd, splitTop, wrapped } from './lex/groups.ts';
import type { Lexeme } from './lex/lexemes.ts';
import { isName, isPunct, isWord } from './lex/scope.ts';
import { isCast, soleValue } from './value.ts';

/** A `column = value` test on the tenant column, as written. */
export interface TenantCondition {
  /** The table or alias in front of the column, when there is one. */
  qualifier: string | undefined;
  /** Undefined when it is a call or the like, which is not read. */
  value: Lexeme | undefined;
  /** The tables whose rows the test removes. */
  filters: Clause['filters'];
}

type Test = Omit<TenantCondition, 'filters'>;

export interface Conditions {
  found: TenantCondition[];
  /** True when a top-level OR made some test not hold for every row. */
  or: boolean;
}

// `==` is SQLite's, `<=>` the equality of MySQL that also compares NULL.
// `= ANY(list)` compares with every value of a list, like `IN`.
const LISTS: ReadonlySet<string> = new Set(['any', 'some', 'all']);
const EQUALS: ReadonlySet<string> = new Set(['=', '==', '<=>']);

/** A side of `=` that is a column: its parts (`schema.table.column`), or undefined. */
function columnParts(side: readonly Lexeme[]): string[] | undefined {
  const end = side.findIndex((l, i) => isPunct(l, ':') && isPunct(side[i + 1], ':'));
  if (end >= 0 && !isCast(side.slice(end))) return undefined;
  const bare = end < 0 ? side : side.slice(0, end);
  if (bare.length % 2 === 0) return undefined;
  const ok = bare.every((l, i) => (i % 2 === 0 ? isName(l) : isPunct(l, '.')));
  return ok ? bare.filter((_, i) => i % 2 === 0).map((l) => l.text) : undefined;
}

/** `tenant_id = $1`, `t.tenant_id = 'a'` or `'a' = tenant_id`, with an optional cast. */
function readCondition(part: readonly Lexeme[], column: string): Test | undefined {
  const eq = part.findIndex((l) => l.kind === 'op' && EQUALS.has(l.text));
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

/**
 * `tenant_id = CAST($1 AS uuid)`, `= current_setting('app.tenant')` or, with
 * the column bound by the driver, MySQL's `?? = ?`: perhaps the tenant.
 */
function unreadCondition(part: readonly Lexeme[], column: string): Test | undefined {
  const eq = part.findIndex((l) => l.kind === 'op' && EQUALS.has(l.text));
  if (eq < 0) return undefined;
  const sides = [part.slice(0, eq), part.slice(eq + 1)];
  if (sides.some((side) => side.length === 1 && side[0]?.text === '??'))
    return { qualifier: undefined, value: undefined };
  const at = sides.findIndex((side) => columnParts(side)?.at(-1) === column);
  const call = sides[1 - at] ?? [];
  const open = call.findIndex((l) => isPunct(l, '('));
  if (at < 0 || open < 1 || !isName(call[0]) || LISTS.has(call[0]?.text ?? '')) return undefined;
  const rest = call.slice(groupEnd(call, open) + 1);
  if (rest.length && !isCast(rest)) return undefined;
  return { qualifier: columnParts(sides[at] ?? [])?.at(-2), value: undefined };
}

/**
 * Adds the tests of a chain of ANDs, entering groups that wrap a whole term.
 * OR, and XOR in MySQL, bind less than AND: one at this level leaves no test that every row
 * passes, `tenant_id = 1 AND a = 2 OR b = 3` included.
 */
function collect(
  lexemes: readonly Lexeme[],
  column: string,
  filters: Clause['filters'],
  into: Conditions,
): void {
  if (splitTop(lexemes, (l) => isWord(l, 'or') || isWord(l, 'xor')).length > 1) {
    into.or = true;
    return;
  }
  let between = false;
  const terms = splitTop(lexemes, (l) => {
    if (isWord(l, 'between')) between = true;
    if (!isWord(l, 'and')) return false;
    const separates = !between;
    between = false;
    return separates;
  });
  for (const term of terms) {
    if (wrapped(term)) collect(term.slice(1, -1), column, filters, into);
    else {
      const found = readCondition(term, column) ?? unreadCondition(term, column);
      if (found) into.found.push({ ...found, filters });
    }
  }
}

/**
 * The tests on the tenant column that the rows a statement touches must
 * pass: the terms of its WHERE clause and of its ON clauses that are joined
 * by AND at the top, including those inside a group that is itself such a
 * term.
 */
export function tenantConditions(lexemes: readonly Lexeme[], column: string): Conditions {
  const into: Conditions = { found: [], or: false };
  for (const { lexemes: clause, filters } of clausesOf(lexemes))
    collect(clause, column, filters, into);
  return into;
}
