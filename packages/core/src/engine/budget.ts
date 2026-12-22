import { PengesaError, type PengesaErrorCode } from '../errors.ts';
import { web } from '../web.ts';

/** Milliseconds from a monotonic clock where there is one. */
export function monotonicNow(): number {
  return web.performance ? web.performance.now() : Date.now();
}

/**
 * A time budget for one inspection. Rules are checked against it between
 * runs; a single rule is never interrupted, so rules must stay linear.
 */
export function createBudget(ms: number, clock: () => number = monotonicNow): () => boolean {
  const deadline = clock() + ms;
  return () => clock() > deadline;
}

/** Longest a request waits for a shared store, or for the sinks of its event. */
export const WAIT_MS = 2_500;

/**
 * `work`, or an error once `ms` have passed: a server that accepts the
 * connection and never answers would hold every request of the application.
 * The work itself goes on, and what becomes of it later is ignored.
 */
export function inTime<T>(
  work: Promise<T>,
  code: PengesaErrorCode,
  what: string,
  ms: number = WAIT_MS,
): Promise<T> {
  let timer: unknown;
  const late = new Promise<never>((_resolve, reject) => {
    const text = `${what} did not answer within ${ms} ms; the request went on without it`;
    timer = web.setTimeout(() => reject(new PengesaError(code, text)), ms);
  });
  return Promise.race([work, late]).finally(() => web.clearTimeout(timer));
}
