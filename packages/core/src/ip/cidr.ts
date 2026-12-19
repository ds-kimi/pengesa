import { type ParsedIp, parseIp } from './parse.ts';

export interface Cidr {
  version: 4 | 6;
  bytes: Uint8Array;
  prefix: number;
}

/** Parses `10.0.0.0/8`, `fd00::/8` or a single address. */
export function parseCidr(input: string): Cidr | null {
  const slash = input.indexOf('/');
  const ip = parseIp(slash === -1 ? input : input.slice(0, slash));
  if (!ip) return null;
  const max = ip.version === 4 ? 32 : 128;
  let prefix = max;
  if (slash !== -1) {
    const p = input.slice(slash + 1).trim();
    if (!/^\d{1,3}$/.test(p)) return null;
    prefix = Number(p);
    // `::ffff:10.0.0.0/104` was folded to IPv4; shift the prefix with it.
    if (ip.version === 4 && input.includes(':')) prefix -= 96;
    if (prefix < 0 || prefix > max) return null;
  }
  return { version: ip.version, bytes: ip.bytes, prefix };
}

export function cidrContains(cidr: Cidr, ip: ParsedIp): boolean {
  if (cidr.version !== ip.version) return false;
  const full = cidr.prefix >> 3;
  for (let i = 0; i < full; i++) if (cidr.bytes[i] !== ip.bytes[i]) return false;
  const bits = cidr.prefix & 7;
  if (bits === 0) return true;
  const mask = (0xff << (8 - bits)) & 0xff;
  return ((cidr.bytes[full] as number) & mask) === ((ip.bytes[full] as number) & mask);
}

/** A compiled list of CIDRs. Invalid entries are reported by config validation. */
export class IpList {
  readonly #cidrs: Cidr[];

  constructor(entries: readonly string[]) {
    this.#cidrs = entries.map(parseCidr).filter((c): c is Cidr => c !== null);
  }

  get size(): number {
    return this.#cidrs.length;
  }

  has(ip: string | ParsedIp | null | undefined): boolean {
    if (!ip) return false;
    const parsed = typeof ip === 'string' ? parseIp(ip) : ip;
    if (!parsed) return false;
    return this.#cidrs.some((c) => cidrContains(c, parsed));
  }
}
