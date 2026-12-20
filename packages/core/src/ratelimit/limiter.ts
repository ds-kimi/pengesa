import type { ResolvedRateLimit } from '../config/types.ts';
import { formatIp } from '../ip/format.ts';
import { parseIp } from '../ip/parse.ts';
import { compilePathPattern } from '../request/paths.ts';
import type { NormalizedRequest } from '../request/types.ts';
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
 * What a client is counted under: its IPv4 address, or its IPv6 /64. A
 * network hands a subscriber at least a /64, so a client can send each
 * request from a new address inside it; counted one by one, those addresses
 * would never reach a limit.
 */
export function clientKey(ip: string): string {
  if (!ip.includes(':')) return ip;
  const parsed = parseIp(ip);
  if (!parsed || parsed.version !== 6) return ip;
  const network = new Uint8Array(16);
  network.set(parsed.bytes.subarray(0, 8));
  return `${formatIp({ version: 6, bytes: network })}/64`;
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
  const key = clientKey(ip);
  for (const limit of limits) {
    if (!limit.matches(request)) continue;
    const counts = await store.hit(`${limit.id}|${key}`, limit.windowMs, now);
    const count = slidingCount(counts, limit.windowMs, now);
    if (count <= limit.limit) continue;
    const resetMs = msUntilFree(counts, limit.windowMs, limit.limit, now);
    return { id: limit.id, limit: limit.limit, count, windowMs: limit.windowMs, resetMs };
  }
  return undefined;
}
