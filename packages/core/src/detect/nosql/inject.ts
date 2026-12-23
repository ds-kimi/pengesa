import type { UserValue } from '../../request/body/types.ts';
import { buildCandidates } from '../candidates.ts';
import { detectCodeInjection } from '../code/inject.ts';
import { folded, leaves } from './leaves.ts';
import { CODE_OPERATORS, isOperator, namesOperator, operatorsIn } from './operators.ts';
import { withParsedJson } from './values.ts';

export interface NoSqlInjection {
  reason: string;
  value: UserValue;
}

/** Filters are walked this deep; a filter is not a document. */
const MAX_DEPTH = 16;

/**
 * The request value that supplied this operator: a field whose name holds
 * the operator, or a value that is the operator, in a request that also
 * holds every constant of the operand.
 * `{ age: { $gt: 18 } }` written by the developer shares its operator with
 * no request field, or its `18` with no request value.
 */
function suppliedBy(
  operator: string,
  operand: unknown,
  values: readonly UserValue[],
): NoSqlInjection | undefined {
  const named = values.filter((v) => operatorsIn(v).includes(operator));
  const asValue = values.find((v) => namesOperator(v, operator));
  if (asValue) named.push(asValue);
  if (!named.length) return undefined;
  // The operand of an operator sent as a value came under a name of its own.
  const sent = new Set((asValue ? values : named).flatMap((v) => [v.value, folded(v.value)]));
  if (!leaves(operand).every((leaf) => leaf(sent))) return undefined;
  return { reason: `operator ${operator} came from the request`, value: named[0] as UserValue };
}

/**
 * The JavaScript an operand holds: a string or a BSON `Code`, on its own for
 * `$where`, in `body`, `init` and the like for the other two.
 */
function codeIn(operand: unknown, nested = true): string[] {
  if (typeof operand === 'string') return [operand];
  if (!operand || typeof operand !== 'object') return [];
  const { code } = operand as { code?: unknown };
  if (typeof code === 'string') return [code];
  return nested ? Object.values(operand).flatMap((child) => codeIn(child, false)) : [];
}

/** A request value inside the JavaScript of an operator that is more than data there. */
function inCode(operand: unknown, values: readonly UserValue[]): NoSqlInjection | undefined {
  const codes = codeIn(operand);
  if (!codes.length) return undefined;
  const candidates = buildCandidates(values);
  for (const code of codes) {
    const candidate = detectCodeInjection(code, candidates)?.candidate;
    if (candidate) {
      const { source, key, original } = candidate;
      const reason = 'request value inside the JavaScript of an operator';
      return { reason, value: { source, key, value: original } };
    }
  }
  return undefined;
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
