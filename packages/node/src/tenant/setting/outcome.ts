import type { AnyMethod } from '../../sinks/patched.ts';
import type { Outcome } from './track.ts';

export type Settle = (outcome: Outcome) => void;

/**
 * An SQLSTATE says that the server refused the statement. Without one, a
 * timeout or a lost connection, it may have run.
 */
export function outcomeOf(error: unknown): Outcome {
  if (error === undefined || error === null) return 'done';
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && /^(?=.*\d)[0-9A-Z]{5}$/.test(code) ? 'failed' : 'lost';
}

/** `fn`, that first tells how the query ended: the next one may be sent from inside it. */
export function hear(fn: unknown, settle: Settle): AnyMethod {
  return function heard(this: unknown, ...args: unknown[]) {
    settle(outcomeOf(args[0]));
    return (fn as AnyMethod).apply(this, args);
  };
}
