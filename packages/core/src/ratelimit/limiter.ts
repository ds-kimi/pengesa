import type { ResolvedRateLimit } from '../config/types.ts';
import { PengesaError } from '../errors.ts';
import { compilePathPattern } from '../request/paths.ts';
import { pathReadings } from '../request/readings/readings.ts';
import type { NormalizedRequest } from '../request/types.ts';
import { keyFor, keyProblem, type RateLimitWho } from './key.ts';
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
  matches(request: NormalizedRequest): boolean;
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
    let told = false;
    return {
      ...limit,
      tellKey: (problem) => {
        if (!told) onError(new PengesaError('PENGESA_CONFIG', keyProblem(limit.id, problem)));
        told = true;
      },
      matches: (request) =>
        (!methods || methods.includes(request.method)) &&
        (!path || pathReadings(request.rawPath).some(path)),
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
    const key = limit.matches(request) ? keyFor(limit, request, who) : undefined;
    if (key === undefined) continue;
    const hit = await probe(limit, store, `${limit.id}|${key}`, now);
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
  key: string,
  now: number,
): Promise<RateLimitHit | undefined> {
  const failures = limit.count === 'failures';
  const answer = failures
    ? store.peek(key, limit.windowMs, now)
    : store.hit(key, limit.windowMs, now);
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
    if (limit.count !== 'failures' || !limit.matches(request)) continue;
    const key = keyFor(limit, request, who);
    if (key !== undefined) await store.hit(`${limit.id}|${key}`, limit.windowMs, now);
  }
}
