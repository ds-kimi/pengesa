import type { UserValue } from '../../request/body/types.ts';
import { operatorsIn } from './operators.ts';

// JavaScript in a `$where` operand that reads the document or stalls the
// server. Linear-time; fuzzed by the ReDoS test.
const WHERE_CODE =
  /\bthis\.\w+\s*(?:[=!<>]=|\.match\()|\bsleep\s*\(\s*\d+\s*\)|;\s*return\s+(?:true|!?\d)/;
// An operator object inside a string value: a JSON body sent as text, or a
// value the application will `JSON.parse`.
const EMBEDDED = /\{\s*"\$(?:ne|gt|gte|lt|lte|in|nin|regex|where|exists|or|expr)"\s*:/;

/**
 * Says whether a request value looks like NoSQL operator injection, and
 * why. Request layer: a match flags the request, it never blocks it.
 */
export function looksLikeNoSqlInjection(value: UserValue): string | undefined {
  const [operator] = operatorsIn(value);
  if (operator) return `field name holds the operator ${operator}`;
  if (value.isKey) return undefined;
  if (EMBEDDED.test(value.value)) return 'value holds an operator object';
  return WHERE_CODE.test(value.value) ? 'value holds JavaScript for $where' : undefined;
}
