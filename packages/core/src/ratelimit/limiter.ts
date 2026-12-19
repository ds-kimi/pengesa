import type { ResolvedRateLimit } from '../config/types.ts';
import { compilePathPattern } from '../request/paths.ts';
import type { NormalizedRequest } from '../request/types.ts';
import { type RateLimitStore, slidingCount } from './store.ts';

export interface RateLimitHit {
  id: string;
  limit: number;
  /** Estimated requests in the sliding window, this one included. */
  count: number;
  windowMs: number;
}

export interface CompiledRateLimit extends ResolvedRateLimit {
  matches(request: NormalizedRequest): boolean;
}

export function compileRateLimits(limits: readonly ResolvedRateLimit[]): CompiledRateLimit[] {
  return limits.map((limit) => {
    const path = limit.path === undefined ? undefined : compilePathPattern(limit.path);
    return {
      ...limit,
      matches: (request) =>
        (!limit.methods || limit.methods.includes(request.method)) && (!path || path(request.path)),
    };
  });
}

/**
 * Counts the request against every matching limit, keyed by client address,
 * and returns the first one exceeded. Without a client address nothing is
 * counted: a shared key would let one client lock out everyone.
 */
export async function checkRateLimits(
  limits: readonly CompiledRateLimit[],
  store: RateLimitStore,
  request: NormalizedRequest,
  ip: string | undefined,
  now: number,
): Promise<RateLimitHit | undefined> {
  if (ip === undefined) return undefined;
  for (const limit of limits) {
    if (!limit.matches(request)) continue;
    const counts = await store.hit(`${limit.id}|${ip}`, limit.windowMs, now);
    const count = slidingCount(counts, limit.windowMs, now);
    if (count > limit.limit)
      return { id: limit.id, limit: limit.limit, count, windowMs: limit.windowMs };
  }
  return undefined;
}
