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
  if ('index' in ref) return Array.isArray(values) ? values[ref.index] : undefined;
  if (Array.isArray(values)) return undefined;
  const named = values as Readonly<Record<string, unknown>>;
  const key = Object.keys(named).find((k) => k.replace(/^[:@$]/, '').toLowerCase() === ref.name);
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

/** The one literal or parameter `side` holds, cast or not (`$1::uuid`). */
export function soleValue(side: readonly Lexeme[]): Lexeme | undefined {
  const value = side[0];
  if (value?.kind !== 'value' && value?.kind !== 'param') return undefined;
  return side.length === 1 || (isPunct(side[1], ':') && isPunct(side[2], ':')) ? value : undefined;
}
