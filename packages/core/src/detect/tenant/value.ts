import { groupEnd } from './lex/groups.ts';
import type { Lexeme } from './lex/lexemes.ts';
import { isPunct } from './lex/scope.ts';

/** The values bound to a query's parameters, by position or by name. */
export type QueryValues = readonly unknown[] | Readonly<Record<string, unknown>> | undefined;

/**
 * How a value in the query compares with the tenant: `same`, `other`,
 * `unbound` when the driver checks the text before its values are known
 * (a prepared statement), or `missing` when the parameter has no value.
 */
export type ValueMatch = 'same' | 'other' | 'unbound' | 'missing';

function textOf(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'bigint') return String(value);
  return undefined;
}

function bound(ref: NonNullable<Lexeme['param']>, values: NonNullable<QueryValues>): unknown {
  if (Array.isArray(values)) return 'index' in ref ? values[ref.index] : undefined;
  // SQLite takes `$1` for a name: Sequelize binds `{ $1: 7, $2: 'ann' }`.
  const name = 'index' in ref ? `${ref.index + 1}` : ref.name;
  const named = values as Readonly<Record<string, unknown>>;
  const key = Object.keys(named).find((k) => k.replace(/^[:@$]/, '').toLowerCase() === name);
  return key === undefined ? undefined : named[key];
}

/** Compares the value `lexeme` stands for with the tenant id. */
export function matchValue(lexeme: Lexeme, tenant: string, values: QueryValues): ValueMatch {
  if (!lexeme.param) return lexeme.text === tenant ? 'same' : 'other';
  if (values === undefined) return 'unbound';
  const value = bound(lexeme.param, values);
  if (value === undefined) return 'missing';
  return textOf(value) === tenant ? 'same' : 'other';
}

const NOT_A_TYPE = new Set(
  'is in like ilike not between similar collate at operator isnull notnull overlaps'.split(' '),
);

/**
 * True when `rest` is one or more casts, `::numeric(10, 2)`, up to its end.
 * `::text = false` or `::text || 'x'` makes another value of what it follows.
 */
export function isCast(rest: readonly Lexeme[]): boolean {
  if (!isPunct(rest[0], ':') || !isPunct(rest[1], ':')) return false;
  return rest.every(
    (l) => l.kind !== 'op' && l.kind !== 'param' && !(l.kind === 'word' && NOT_A_TYPE.has(l.text)),
  );
}

/** The one literal or parameter `side` holds, cast or not: `$1::uuid`, `($1)::uuid`. */
export function soleValue(side: readonly Lexeme[]): Lexeme | undefined {
  const end = isPunct(side[0], '(') ? groupEnd(side, 0) : 0;
  if (end < 0) return undefined;
  const value = end ? soleValue(side.slice(1, end)) : side[0];
  if (value?.kind !== 'value' && value?.kind !== 'param') return undefined;
  const rest = side.slice(end + 1);
  return !rest.length || isCast(rest) ? value : undefined;
}
