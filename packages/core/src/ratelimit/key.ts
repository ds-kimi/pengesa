import { PengesaError } from '../errors.ts';
import { type Cidr, cidrContains, parseCidr } from '../ip/cidr.ts';
import { formatIp } from '../ip/format.ts';
import { parseIp } from '../ip/parse.ts';
import type { NormalizedRequest } from '../request/types.ts';
import type { CompiledRateLimit } from './limiter.ts';

/** `64:ff9b::/96`: a gateway writes each IPv4 client of a server that speaks IPv6 alone in the last four bytes. */
const FROM_IPV4 = parseCidr('64:ff9b::/96') as Cidr;

/**
 * What a client is counted under: its IPv4 address, or its IPv6 /64. A
 * network hands a subscriber at least a /64, so a client can send each
 * request from a new address inside it; counted one by one, those addresses
 * would never reach a limit. Those of a gateway from IPv4 are all in one /64,
 * where one client would use up the limit of every other.
 */
export function clientKey(ip: string): string {
  if (!ip.includes(':')) return ip;
  const parsed = parseIp(ip);
  if (!parsed || parsed.version !== 6) return ip;
  if (cidrContains(FROM_IPV4, parsed)) return ip;
  const network = new Uint8Array(16);
  network.set(parsed.bytes.subarray(0, 8));
  return `${formatIp({ version: 6, bytes: network })}/64`;
}

/** Longer keys are kept as their start and a hash. */
const MAX_KEY = 100;

/**
 * `text` in a bounded length, a different one for a different text. The
 * client writes these, and tens of thousands are kept: whole, they would be
 * gigabytes, and Cloudflare KV refuses a key over 512 bytes.
 */
export function shortKey(text: string): string {
  if (text.length <= MAX_KEY) return text;
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193);
    b = Math.imul(b ^ code, 0x5bd1e995) ^ (b >>> 15);
  }
  const hash = [a, b].map((part) => (part >>> 0).toString(36)).join('.');
  return `${text.slice(0, MAX_KEY)}#${text.length}.${hash}`;
}

/** Reports, the first time, a key function that gives nothing to count under. */
export function keyTeller(
  id: string,
  onError: (error: unknown) => void,
): (problem: string) => void {
  let told = false;
  return (problem) => {
    if (told) return;
    told = true;
    const text = `the key function of rate limit "${id}" ${problem}. Such a request is not counted. This is said once.`;
    onError(new PengesaError('PENGESA_CONFIG', text));
  };
}

/** Who is counting: the request layer (address and function keys) or `setUser` (user keys). */
export interface RateLimitWho {
  ip: string | undefined;
  /** Set only for the pass made when the user becomes known. */
  user?: string | undefined;
}

/**
 * The store key of `request` under `limit` for this pass, or undefined when
 * it is not counted here. A key function that throws, or gives something else
 * than a string, counts nothing (fail open), and is reported once.
 */
export function keyFor(
  limit: CompiledRateLimit,
  request: NormalizedRequest,
  who: RateLimitWho,
): string | undefined {
  if ((limit.key === 'user') !== (who.user !== undefined)) return undefined;
  if (limit.key === 'user') return `u:${shortKey(String(who.user))}`;
  if (limit.key === 'ip') return who.ip === undefined ? undefined : clientKey(who.ip);
  try {
    const key: unknown = limit.key(request);
    if (typeof key === 'string') return `f:${shortKey(key)}`;
    if (key === undefined || key === null) return undefined;
    const isPromise = typeof (key as { then?: unknown }).then === 'function';
    limit.tellKey(`gave a ${isPromise ? 'promise' : typeof key}, not a string`);
    // Nobody waits for it: rejected, it would end the process.
    if (isPromise) (key as Promise<unknown>).then(undefined, () => {});
  } catch (error) {
    limit.tellKey(`threw: ${String((error as Error)?.message ?? error)}`);
  }
  return undefined;
}
