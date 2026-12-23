import type { ResolvedRateLimit } from '../config/types.ts';
import { compilePathPattern } from '../request/paths.ts';
import { callsOf } from '../request/readings/guarded.ts';
import { pathReadings } from '../request/readings/readings.ts';
import type { NormalizedRequest } from '../request/types.ts';
import { keyFor, keyTeller, type RateLimitWho } from './key.ts';
import { msUntilFree, type RateLimitStore, slidingCount } from './store.ts';

export interface RateLimitHit {
  id: string;
  limit: number;
  /** Estimated requests in the sliding window, this one included. */
  count: number;
  windowMs: number;
  /** Milliseconds until the window frees a slot. */
  resetMs: number;
}

export interface CompiledRateLimit extends ResolvedRateLimit {
  /** How often this request counts: 0 when the limit is not for it, more than 1 for a tRPC batch. */
  timesFor(request: NormalizedRequest): number;
  /** Reports, once, that the key function gives nothing to count under. */
  tellKey(problem: string): void;
}

/** Compiles the path pattern of each limit once. */
export function compileRateLimits(
  limits: readonly ResolvedRateLimit[],
  onError: (error: unknown) => void = () => {},
): CompiledRateLimit[] {
  return limits.map((limit) => {
    const path = limit.path === undefined ? undefined : compilePathPattern(limit.path);
    // A HEAD request runs the handler of GET.
    const methods = limit.methods?.includes('GET') ? [...limit.methods, 'HEAD'] : limit.methods;
    return {
      ...limit,
      tellKey: keyTeller(limit.id, onError),
      timesFor: (request) => {
        if (methods && !methods.includes(request.method)) return 0;
        if (!path) return 1;
        return callsOf(request).count(path) || Number(pathReadings(request.rawPath).some(path));
      },
    };
  });
}

/**
 * Counts the request against every matching limit and returns the first
 * one exceeded. Without a key nothing is counted: a shared key would let
 * one client lock out everyone.
 */
export async function checkRateLimits(
  limits: readonly CompiledRateLimit[],
  store: RateLimitStore,
  request: NormalizedRequest,
  who: RateLimitWho,
  now: number,
): Promise<RateLimitHit | undefined> {
  for (const limit of limits) {
    const times = limit.timesFor(request);
    const key = times ? keyFor(limit, request, who) : undefined;
    if (key === undefined) continue;
    const hit = await probe(limit, store, { key: `${limit.id}|${key}`, times }, now);
    if (hit) return hit;
  }
  return undefined;
}

/**
 * One limit for one key. An `all` limit counts this request and refuses
 * past the limit. A `failures` limit only reads: the failures already
 * counted refuse this request once they reach the limit.
 */
async function probe(
  limit: CompiledRateLimit,
  store: RateLimitStore,
  { key, times }: { key: string; times: number },
  now: number,
): Promise<RateLimitHit | undefined> {
  const failures = limit.count === 'failures';
  const answer = failures
    ? store.peek(key, limit.windowMs, now)
    : store.hit(key, limit.windowMs, now, times);
  const counts = await answer;
  const count = slidingCount(counts, limit.windowMs, now);
  if (failures ? count < limit.limit : count <= limit.limit) return undefined;
  const free = failures ? limit.limit - 1 : limit.limit;
  const resetMs = msUntilFree(counts, limit.windowMs, free, now);
  return { id: limit.id, limit: limit.limit, count, windowMs: limit.windowMs, resetMs };
}

/** Counts a failed response against the matching `failures` limits. */
export async function countFailures(
  limits: readonly CompiledRateLimit[],
  store: RateLimitStore,
  request: NormalizedRequest,
  who: RateLimitWho,
  now: number,
): Promise<void> {
  for (const limit of limits) {
    const times = limit.count === 'failures' ? limit.timesFor(request) : 0;
    const key = times ? keyFor(limit, request, who) : undefined;
    if (key !== undefined) await store.hit(`${limit.id}|${key}`, limit.windowMs, now, times);
  }
}
