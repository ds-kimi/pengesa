import { isUnawaited } from './unawaited.ts';

/** Error codes. Code is the contract; never test errors with `instanceof`. */
export type PengesaErrorCode =
  | 'PENGESA_BLOCKED'
  | 'PENGESA_CONFIG'
  /** A guard's schema refused the input; `issues` says why. */
  | 'PENGESA_INVALID_INPUT'
  /** A guard's `auth` callback refused the caller. */
  | 'PENGESA_UNAUTHORIZED'
  /** A shared rate-limit store failed; the request went uncounted. */
  | 'PENGESA_STORE'
  /** An event sink failed or dropped events; requests were not affected. */
  | 'PENGESA_SINK';

export class PengesaError extends Error {
  readonly code: PengesaErrorCode;
  readonly ruleId: string | undefined;
  /** Validation problems, for `PENGESA_INVALID_INPUT`. */
  readonly issues: readonly unknown[] | undefined;

  constructor(
    code: PengesaErrorCode,
    message: string,
    ruleId?: string,
    issues?: readonly unknown[],
  ) {
    super(message);
    this.name = 'PengesaError';
    this.code = code;
    this.ruleId = ruleId;
    this.issues = issues;
  }
}

function codeOf(value: unknown): unknown {
  return value !== null && typeof value === 'object'
    ? (value as { code?: unknown }).code
    : undefined;
}

/**
 * True when `error` is a block raised by any copy of pengesa. Also looks at
 * `error.cause`, because a blocked `fetch` rejects with `TypeError: fetch
 * failed` whose cause carries the code.
 */
export function isBlockedError(error: unknown): boolean {
  if (codeOf(error) === 'PENGESA_BLOCKED') return true;
  const cause =
    error !== null && typeof error === 'object' ? (error as { cause?: unknown }).cause : undefined;
  return codeOf(cause) === 'PENGESA_BLOCKED';
}

/**
 * `onError` as pengesa calls it: from timers and promises nobody awaits,
 * where an error reporter that throws, or an async one that rejects, would
 * end the process.
 */
export function safely(onError: (error: unknown) => void): (error: unknown) => void {
  return (error) => {
    try {
      isUnawaited(onError(error));
    } catch {
      // Nobody is left to tell.
    }
  };
}

/** Creates the error thrown by a sink in block mode. */
export function blockedError(ruleId: string, reason: string): PengesaError {
  return new PengesaError('PENGESA_BLOCKED', `Blocked by pengesa (${ruleId}): ${reason}`, ruleId);
}
