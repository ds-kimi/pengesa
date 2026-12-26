import { IpList } from './cidr.ts';
import { formatIp, normalizeIp } from './format.ts';
import { parseIp } from './parse.ts';

/**
 * How far to trust forwarding headers.
 * - `false` (default): never; use the platform address, then the socket.
 * - `true`: trust every hop; the left-most forwarded address is the client.
 *   Only correct when every request passes through a proxy that overwrites
 *   the header.
 * - a number `n`: exactly `n` proxies sit in front of the app.
 * - a list of CIDRs: addresses of the trusted proxies.
 */
export type TrustProxy = boolean | number | readonly string[];

export interface AddressSource {
  /** Set by an adapter from a source the platform guarantees (Vercel, Cloudflare). */
  platformIp?: string | undefined;
  /** Remote address of the TCP connection. */
  socketIp?: string | undefined;
  /** Raw `X-Forwarded-For` value(s). */
  forwardedFor?: string | undefined;
}

/** Walks left past `hops` proxies, never past an address that does not parse. */
function byHopCount(chain: readonly string[], hops: number): string | undefined {
  let last: string | undefined;
  for (let hop = 0, index = chain.length - 1; hop <= hops && index >= 0; hop++, index--) {
    const ip = normalizeIp(chain[index] as string);
    if (!ip) return last;
    last = ip;
  }
  return last;
}

const compiled = new WeakMap<readonly string[], { from: readonly string[]; list: IpList }>();

/** The list of `entries`, parsed once: a CDN has twenty, and every request asks. */
function listOf(entries: readonly string[]): IpList {
  const known = compiled.get(entries);
  // The array is the application's own, which may write in it later.
  if (known?.from.length === entries.length && known.from.every((e, i) => e === entries[i]))
    return known.list;
  const list = new IpList(entries);
  compiled.set(entries, { from: [...entries], list });
  return list;
}

/** Walks left while the address belongs to a trusted proxy. */
function byProxyList(chain: readonly string[], proxies: IpList): string | undefined {
  let last: string | undefined;
  for (let index = chain.length - 1; index >= 0; index--) {
    const ip = parseIp(chain[index] as string);
    if (!ip) return last;
    last = formatIp(ip);
    if (!proxies.has(ip)) return last;
  }
  return last;
}

/** Resolves the client address. Returns undefined rather than guess. */
export function resolveClientIp(
  source: AddressSource,
  trust: TrustProxy = false,
): string | undefined {
  const platform = source.platformIp ? normalizeIp(source.platformIp) : null;
  if (platform) return platform;
  const socket = source.socketIp ? normalizeIp(source.socketIp) : null;
  if (trust === false || trust === 0) return socket ?? undefined;
  const chain = (source.forwardedFor ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (socket) chain.push(socket);
  if (trust === true) {
    for (const entry of chain) {
      const ip = normalizeIp(entry);
      if (ip) return ip;
    }
    return undefined;
  }
  // The nearest proxy is the peer of the socket. Behind a Unix socket it has no
  // address and is not in the chain, but it is still one of the hops.
  if (typeof trust === 'number') return byHopCount(chain, socket ? trust : trust - 1);
  return byProxyList(chain, listOf(trust));
}
