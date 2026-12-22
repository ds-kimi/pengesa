import { groupEnd, splitTop } from '../lex/groups.ts';
import type { Lexeme } from '../lex/lexemes.ts';
import { isName, isPunct, isWord } from '../lex/scope.ts';
import { matchValue, type QueryValues, soleValue } from '../value.ts';
import { bulkProblem } from './bulk.ts';

/** Why a statement fails the tenant check: sure of it, or unable to tell. */
export interface TenantProblem {
  sure: boolean;
  reason: string;
}

export interface InsertCheck {
  column: string;
  tenant: string;
  values?: QueryValues;
}

const STOPS: ReadonlySet<string> = new Set(['values', 'value', 'select', 'set', 'default', 'with']);
const unsure = (reason: string): TenantProblem => ({ sure: false, reason });

/** Index of the first piece after `INSERT INTO name [AS alias]`. */
function afterTable(lexemes: readonly Lexeme[]): number {
  let i = lexemes.findIndex((l) => isWord(l, 'into')) + 1;
  while (isPunct(lexemes[i], '.') || (isName(lexemes[i]) && !STOPS.has(lexemes[i]?.text ?? '')))
    i++;
  return i;
}

/** Checks the tenant column of each row of `VALUES (...), (...)` from `at`. */
function checkRows(
  lexemes: readonly Lexeme[],
  at: number,
  index: number,
  check: InsertCheck,
): TenantProblem | undefined {
  const list = lexemes[at];
  if (list?.param) return bulkProblem(list.param, index, check);
  let i = at;
  while (isPunct(lexemes[i], '(') || isWord(lexemes[i], 'row')) {
    if (isWord(lexemes[i], 'row')) i++;
    const end = groupEnd(lexemes, i);
    if (end < 0) return unsure('a row of the INSERT is not closed');
    const cell = splitTop(lexemes.slice(i + 1, end), (l) => isPunct(l, ','))[index] ?? [];
    const value = soleValue(cell);
    if (!value) return unsure(`the INSERT sets ${check.column} to an expression`);
    const match = matchValue(value, check.tenant, check.values);
    if (match === 'other') return { sure: true, reason: `the INSERT sets another ${check.column}` };
    if (match === 'missing') return unsure(`the value of ${check.column} is not bound`);
    i = isPunct(lexemes[end + 1], ',') ? end + 2 : lexemes.length;
  }
  return undefined;
}

/**
 * Checks that an INSERT sets the tenant column to the tenant in every row.
 * Only `INSERT INTO t (columns) VALUES (...)` is read; another shape
 * (`INSERT ... SELECT`, no column list, MySQL `SET`) is unsure.
 */
export function checkInsert(
  lexemes: readonly Lexeme[],
  check: InsertCheck,
): TenantProblem | undefined {
  const open = afterTable(lexemes);
  const close = isPunct(lexemes[open], '(') ? groupEnd(lexemes, open) : -1;
  if (close < 0 || isWord(lexemes[open + 1], 'select'))
    return unsure('the INSERT has no column list');
  const columns = splitTop(lexemes.slice(open + 1, close), (l) => isPunct(l, ','));
  const index = columns.findIndex((c) => c[c.length - 1]?.text === check.column);
  const keyword = lexemes[close + 1];
  if (!isWord(keyword, 'values') && !isWord(keyword, 'value'))
    return unsure('the INSERT does not use VALUES');
  if (index < 0) return { sure: true, reason: `the INSERT does not set ${check.column}` };
  return checkRows(lexemes, close + 2, index, check);
}
