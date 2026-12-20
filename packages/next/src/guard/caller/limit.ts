import {
  ENGINE_RULES,
  MemoryStore,
  msUntilFree,
  PengesaError,
  parseDuration,
  type RateLimitRetry,
  type RateLimitStore,
  slidingCount,
} from '@pengesa/core';
import type { GuardSession } from '../../scope/types.ts';

export interface GuardRateLimit {
  /** Calls allowed per window and client address. */
  limit: number;
  /** Milliseconds, or `'30s'`, `'1m'`, `'1h'`. */
  window: number | string;
  /** Name in events and in the store key. Needed with a shared store. */
  id?: string;
  /** Default: memory, per instance (see the rate-limit guide). */
  store?: RateLimitStore;
}

/** Checks one call; the retry to answer with when the call must stop. */
export type GuardLimiter = (session: GuardSession) => Promise<RateLimitRetry | undefined>;

/** A checker for one guard's limit; throws `PENGESA_CONFIG` on a bad one. */
export function rateLimiter(
  spec: GuardRateLimit | undefined,
  fallbackId: string,
): GuardLimiter | undefined {
  if (!spec) return undefined;
  const windowMs = parseDuration(spec.window);
  if (!windowMs || !Number.isInteger(spec.limit) || spec.limit < 1)
    throw new PengesaError('PENGESA_CONFIG', `Invalid rate limit for ${spec.id ?? fallbackId}`);
  const id = spec.id ?? fallbackId;
  const store = spec.store ?? new MemoryStore();
  return async (session) => {
    // Without an address every client would share one counter, and one of
    // them could lock out the rest: nothing is counted.
    if (session.ip === undefined) return undefined;
    const now = Date.now();
    const counts = await store.hit(`guard:${id}|${session.ip}`, windowMs, now);
    const count = slidingCount(counts, windowMs, now);
    if (count <= spec.limit) return undefined;
    const resetMs = msUntilFree(counts, windowMs, spec.limit, now);
    const retry = { limit: spec.limit, windowMs, resetMs };
    const stops = session.report(ENGINE_RULES.rateLimit, {
      reason: `rate limit "${id}" exceeded: ${Math.ceil(count)} calls for ${spec.limit} per ${windowMs} ms`,
      key: id,
      retry,
    });
    return stops ? retry : undefined;
  };
}
