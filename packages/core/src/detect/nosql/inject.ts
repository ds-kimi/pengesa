import type { UserValue } from '../../request/body/types.ts';
import { isInert } from '../match.ts';
import { leaves } from './leaves.ts';
import { CODE_OPERATORS, isOperator, operatorsIn } from './operators.ts';
import { withParsedJson } from './values.ts';

export interface NoSqlInjection {
  reason: string;
  value: UserValue;
}

/** Filters are walked this deep; a filter is not a document. */
const MAX_DEPTH = 16;

/**
 * The request value that supplied this operator: a field whose name holds
 * the operator, in a request that also holds every constant of the operand.
 * `{ age: { $gt: 18 } }` written by the developer shares its operator with
 * no request field, or its `18` with no request value.
 */
function suppliedBy(
  operator: string,
  operand: unknown,
  values: readonly UserValue[],
): NoSqlInjection | undefined {
  const named = values.filter((v) => operatorsIn(v).includes(operator));
  if (!named.length) return undefined;
  const sent = new Set(named.map((v) => v.value));
  if (!leaves(operand).every((leaf) => leaf !== undefined && sent.has(leaf))) return undefined;
  return { reason: `operator ${operator} came from the request`, value: named[0] as UserValue };
}

/** A request value inside the JavaScript of `$where`, with syntax of its own. */
function inCode(operand: unknown, values: readonly UserValue[]): NoSqlInjection | undefined {
  if (typeof operand !== 'string') return undefined;
  const value = values.find(
    (v) => !isInert(v.value) && /['"`;(){}=]/.test(v.value) && operand.includes(v.value),
  );
  return value && { reason: 'request value inside the JavaScript of an operator', value };
}

function walk(
  filter: unknown,
  values: readonly UserValue[],
  depth: number,
): NoSqlInjection | undefined {
  if (!filter || typeof filter !== 'object' || depth > MAX_DEPTH) return undefined;
  for (const [key, operand] of Object.entries(filter)) {
    const found =
      (isOperator(key) && suppliedBy(key, operand, values)) ||
      (CODE_OPERATORS.has(key) && inCode(operand, values)) ||
      walk(operand, values, depth + 1);
    if (found) return found;
  }
  return undefined;
}

/**
 * Looks, in a filter, pipeline or update about to be sent to MongoDB, for
 * an operator the request supplied: `{ password: { $ne: null } }` where the
 * application expected `{ password: "..." }`. `values` are the request's
 * values with their names (`RequestContext` values, not candidates: the
 * name is what carries the operator).
 */
export function detectNoSqlInjection(
  filter: unknown,
  values: readonly UserValue[],
): NoSqlInjection | undefined {
  if (!filter || typeof filter !== 'object') return undefined;
  return walk(filter, withParsedJson(values), 0);
}
