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

/** Compiles the path pattern of each limit once. */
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

/** Who is counting: the request layer (address and function keys) or `setUser` (user keys). */
export interface RateLimitWho {
  ip: string | undefined;
  /** Set only for the pass made when the user becomes known. */
  user?: string | undefined;
}

/**
 * The store key of `request` under `limit` for this pass, or undefined when
 * it is not counted here. A key function that throws counts nothing (fail open).
 */
function keyFor(limit: CompiledRateLimit, request: NormalizedRequest, who: RateLimitWho) {
  if ((limit.key === 'user') !== (who.user !== undefined)) return undefined;
  if (limit.key === 'user') return `u:${who.user}`;
  if (limit.key === 'ip') return who.ip === undefined ? undefined : clientKey(who.ip);
  try {
    const key = limit.key(request);
    return typeof key === 'string' ? `f:${key}` : undefined;
  } catch {
    return undefined;
  }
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
    const counts = await store.hit(`${limit.id}|${key}`, limit.windowMs, now);
    const count = slidingCount(counts, limit.windowMs, now);
    if (count <= limit.limit) continue;
    const resetMs = msUntilFree(counts, limit.windowMs, limit.limit, now);
    return { id: limit.id, limit: limit.limit, count, windowMs: limit.windowMs, resetMs };
  }
  return undefined;
}
