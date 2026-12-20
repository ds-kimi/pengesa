import { type RateLimitRetry, retryOf } from '@pengesa/core';

/** Why a guard refused a call, as handed to `onRefused`. */
export interface Refusal {
  code: 'PENGESA_BLOCKED' | 'PENGESA_INVALID_INPUT' | 'PENGESA_UNAUTHORIZED';
  /** Rule that blocked, for `PENGESA_BLOCKED`. */
  ruleId?: string | undefined;
  /** When a rate limit refused the call: when to come back. */
  retry?: RateLimitRetry | undefined;
  /** Validation problems, for `PENGESA_INVALID_INPUT`. */
  issues?: readonly unknown[] | undefined;
}

const CODES: ReadonlySet<unknown> = new Set([
  'PENGESA_BLOCKED',
  'PENGESA_INVALID_INPUT',
  'PENGESA_UNAUTHORIZED',
]);

/**
 * The refusal an error stands for, or undefined for any other error. Read
 * from `code`, so an error thrown by another bundled copy counts too.
 */
export function refusalOf(error: unknown): Refusal | undefined {
  // A blocked `fetch` rejects with `TypeError: fetch failed`; the block is its cause.
  for (const candidate of [error, (error as { cause?: unknown } | null)?.cause]) {
    const found = candidate as { code?: unknown; ruleId?: string; issues?: readonly unknown[] };
    if (found && typeof found === 'object' && CODES.has(found.code))
      return {
        code: found.code as Refusal['code'],
        ruleId: found.ruleId,
        retry: retryOf(found),
        issues: found.issues,
      };
  }
  return undefined;
}
