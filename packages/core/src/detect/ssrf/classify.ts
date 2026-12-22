import { type Cidr, cidrContains, parseCidr } from '../../ip/cidr.ts';
import { addressOf } from './host.ts';

/** Where a host leads, as far as its text can tell. */
export type HostClass =
  | 'public'
  | 'loopback'
  | 'private'
  | 'link-local'
  /** Cloud instance metadata service. */
  | 'metadata'
  | 'unspecified'
  /** A name that only resolves inside a network (`*.internal`, `*.local`). */
  | 'internal-name';

// https://www.iana.org/assignments/iana-ipv4-special-registry
// https://www.iana.org/assignments/iana-ipv6-special-registry
const RANGES: ReadonlyArray<readonly [HostClass, string]> = [
  // AWS, GCP, Azure, DigitalOcean, OpenStack; AWS ECS task; Alibaba; AWS over IPv6.
  ['metadata', '169.254.169.254'],
  ['metadata', '169.254.170.2'],
  ['metadata', '100.100.100.200'],
  ['metadata', 'fd00:ec2::254'],
  // GCP over IPv6; the Azure platform address, public in form and only reachable inside.
  ['metadata', 'fd20:ce::254'],
  ['metadata', '168.63.129.16'],
  ['loopback', '127.0.0.0/8'],
  ['loopback', '::1'],
  ['unspecified', '0.0.0.0/8'],
  ['unspecified', '::'],
  ['private', '10.0.0.0/8'],
  ['private', '172.16.0.0/12'],
  ['private', '192.168.0.0/16'],
  ['private', '100.64.0.0/10'],
  ['private', '198.18.0.0/15'],
  ['private', '192.0.0.0/24'],
  ['private', '240.0.0.0/4'],
  ['private', 'fc00::/7'],
  ['private', 'fec0::/10'],
  // NAT64 inside one network, RFC 8215.
  ['private', '64:ff9b:1::/48'],
  ['link-local', '169.254.0.0/16'],
  ['link-local', 'fe80::/10'],
];
const COMPILED = RANGES.map(([kind, range]) => [kind, parseCidr(range) as Cidr] as const);

const METADATA_NAMES = new Set(['metadata.google.internal', 'metadata', 'instance-data']);
const INTERNAL_NAME =
  /(?:^|\.)(?:internal|local|localdomain|lan|intranet|corp|home\.arpa|svc|cluster\.local)$/;

function classifyName(name: string): HostClass {
  if (name === 'localhost' || name.endsWith('.localhost')) return 'loopback';
  if (METADATA_NAMES.has(name)) return 'metadata';
  return INTERNAL_NAME.test(name) ? 'internal-name' : 'public';
}

/**
 * Classifies a host name or address without resolving it. A public name
 * that resolves to a private address is `public` here; the connect-level
 * check sees the address that is dialled and classifies that.
 */
export function classifyHost(host: string): HostClass {
  const ip = addressOf(host);
  if (!ip) return classifyName(host.trim().toLowerCase().replace(/\.$/, ''));
  for (const [kind, range] of COMPILED) {
    if (cidrContains(range, ip)) return kind;
  }
  return 'public';
}
