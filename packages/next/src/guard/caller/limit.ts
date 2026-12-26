import {
  clientKey,
  ENGINE_RULES,
  MemoryStore,
  msUntilFree,
  PengesaError,
  parseDuration,
  patientStore,
  type RateLimitRetry,
  type RateLimitStore,
  slidingCount,
} from '@pengesa/core';
import type { GuardSession } from '../../scope/types.ts';
import { isFailure, tolerant } from './failure.ts';

export interface GuardRateLimit {
  /** Calls allowed per window and client address. */
  limit: number;
  /** Milliseconds, or `'30s'`, `'1m'`, `'1h'`. */
  window: number | string;
  /** Name in events and in the store key. Needed with a shared store. */
  id?: string;
  /** Default: memory, per instance (see the rate-limit guide). */
  store?: RateLimitStore;
  /**
   * `'all'` (default) counts every call. `'failures'` counts only calls
   * that fail: a response of 400 or more (other than 429) or a thrown error,
   * a refused `auth` included. For sign-in forms.
   */
  count?: 'all' | 'failures';
}

/** One guard's limit: the check before the call, and the watch around it. */
export interface GuardLimiter {
  /** The retry to answer with when the call must stop. */
  check(session: GuardSession): Promise<RateLimitRetry | undefined>;
  /** Runs the guarded call; a `failures` limit counts it when it fails. */
  watch<T>(session: GuardSession, run: () => Promise<T>): Promise<T>;
}

interface Spec {
  id: string;
  limit: number;
  windowMs: number;
  store: RateLimitStore;
  failures: boolean;
}

/** Counts (or, for a failures limit, reads) and reports past the limit. */
async function check(spec: Spec, session: GuardSession): Promise<RateLimitRetry | undefined> {
  // Without an address every client would share one counter, and one of
  // them could lock out the rest: nothing is counted.
  if (session.ip === undefined) return undefined;
  const now = Date.now();
  const key = `guard:${spec.id}|${clientKey(session.ip)}`;
  const counts = spec.failures
    ? await spec.store.peek(key, spec.windowMs, now)
    : await spec.store.hit(key, spec.windowMs, now);
  const count = slidingCount(counts, spec.windowMs, now);
  if (spec.failures ? count < spec.limit : count <= spec.limit) return undefined;
  const free = spec.failures ? spec.limit - 1 : spec.limit;
  const retry = {
    limit: spec.limit,
    windowMs: spec.windowMs,
    resetMs: msUntilFree(counts, spec.windowMs, free, now),
  };
  const stops = session.report(ENGINE_RULES.rateLimit, {
    reason: `rate limit "${spec.id}" exceeded: ${Math.ceil(count)} calls for ${spec.limit} per ${spec.windowMs} ms`,
    key: spec.id,
    retry,
  });
  return stops ? retry : undefined;
}

/**
 * Runs the call; counts a failure for a failures limit. `reached` says whether
 * the call came as far as the limit: one from another site did not, and a page
 * there could lock its visitors out of the sign-in.
 */
async function watch<T>(
  spec: Spec,
  session: GuardSession,
  run: () => Promise<T>,
  reached: () => boolean,
): Promise<T> {
  if (!spec.failures || session.ip === undefined) return run();
  const key = `guard:${spec.id}|${clientKey(session.ip)}`;
  let failed = false;
  try {
    const out = await run();
    failed = out instanceof Response && out.status >= 400 && out.status !== 429;
    return out;
  } catch (error) {
    failed = isFailure(error);
    throw error;
  } finally {
    if (failed && reached())
      await tolerant(session, () => spec.store.hit(key, spec.windowMs, Date.now()));
  }
}

/** A checker for one guard's limit; throws `PENGESA_CONFIG` on a bad one. */
export function rateLimiter(
  options: GuardRateLimit | undefined,
  fallbackId: string,
): GuardLimiter | undefined {
  if (!options) return undefined;
  const windowMs = parseDuration(options.window);
  const id = options.id ?? fallbackId;
  const { limit, count } = options;
  const known = !count || count === 'all' || count === 'failures';
  if (!windowMs || !Number.isInteger(limit) || limit < 1 || !known)
    throw new PengesaError('PENGESA_CONFIG', `Invalid rate limit for ${id}`);
  const spec = {
    id,
    limit,
    windowMs,
    store: options.store ? patientStore(options.store) : new MemoryStore(),
    failures: count === 'failures',
  };
  const reached = new WeakSet<GuardSession>();
  return {
    check: (session) => {
      reached.add(session);
      return tolerant(session, () => check(spec, session));
    },
    watch: (session, run) => watch(spec, session, run, () => reached.has(session)),
  };
}
