import {
  ENGINE_RULES,
  MemoryStore,
  PengesaError,
  parseDuration,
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

/** A checker for one guard's limit; throws `PENGESA_CONFIG` on a bad one. */
export function rateLimiter(
  spec: GuardRateLimit | undefined,
  fallbackId: string,
): ((session: GuardSession) => Promise<boolean>) | undefined {
  if (!spec) return undefined;
  const windowMs = parseDuration(spec.window);
  if (!windowMs || !Number.isInteger(spec.limit) || spec.limit < 1)
    throw new PengesaError('PENGESA_CONFIG', `Invalid rate limit for ${spec.id ?? fallbackId}`);
  const id = spec.id ?? fallbackId;
  const store = spec.store ?? new MemoryStore();
  return async (session) => {
    // Without an address every client would share one counter, and one of
    // them could lock out the rest: nothing is counted.
    if (session.ip === undefined) return false;
    const now = Date.now();
    const counts = await store.hit(`guard:${id}|${session.ip}`, windowMs, now);
    const count = slidingCount(counts, windowMs, now);
    if (count <= spec.limit) return false;
    return session.report(ENGINE_RULES.rateLimit, {
      reason: `rate limit "${id}" exceeded: ${Math.ceil(count)} calls for ${spec.limit} per ${windowMs} ms`,
      key: id,
    });
  };
}
