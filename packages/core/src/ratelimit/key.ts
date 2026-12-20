import { formatIp } from '../ip/format.ts';
import { parseIp } from '../ip/parse.ts';
import type { NormalizedRequest } from '../request/types.ts';
import type { CompiledRateLimit } from './limiter.ts';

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
export function keyFor(
  limit: CompiledRateLimit,
  request: NormalizedRequest,
  who: RateLimitWho,
): string | undefined {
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
