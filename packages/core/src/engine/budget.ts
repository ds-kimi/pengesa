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
