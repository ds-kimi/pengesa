import { parseCidr } from '../../ip/cidr.ts';
import type { TrustProxy } from '../../ip/client.ts';
import { checkPathPattern } from '../../request/paths.ts';
import type { ResolvedConfig, RestrictEntry } from '../types.ts';
import { isObject, show } from '../values.ts';
import { allowAllWarnings, allowKeyWarnings, patternWarnings } from './keys.ts';
import { allowIpWarnings, FIRST_ADDRESS } from './lists.ts';

function entryProblems(entry: unknown, where: string): string[] {
  if (!isObject(entry)) return [`${where} must be an object with path and ips`];
  const unknown = Object.keys(entry).filter((key) => key !== 'path' && key !== 'ips');
  const out = unknown.length ? [`${where} has unknown keys: ${unknown.join(', ')}`] : [];
  const { path, ips } = entry;
  const pathError = typeof path === 'string' ? checkPathPattern(path) : 'must be a string';
  if (pathError) out.push(`${where}.path ${pathError} (got ${show(path)})`);
  if (!Array.isArray(ips) || !ips.length) {
    out.push(`${where}.ips must be a non-empty list of addresses or CIDRs (got ${show(ips)})`);
    return out;
  }
  ips.forEach((ip: unknown, i: number) => {
    if (typeof ip !== 'string' || !parseCidr(ip))
      out.push(`${where}.ips[${i}] is not an address or CIDR (got ${show(ip)})`);
  });
  return out;
}

/** Reads `restrict`: paths only the listed addresses may reach. */
export function readRestrict(raw: unknown, problems: string[]): RestrictEntry[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    problems.push('restrict must be a list like [{ path: "/admin/**", ips: ["10.0.0.0/8"] }]');
    return [];
  }
  const out: RestrictEntry[] = [];
  raw.forEach((entry: unknown, i: number) => {
    const found = entryProblems(entry, `restrict[${i}]`);
    problems.push(...found);
    if (!found.length) out.push(entry as RestrictEntry);
  });
  return out;
}

/**
 * Warnings for `restrict` entries while `trustProxy` is off: behind a
 * proxy every client has the proxy's address, so a list that holds it lets
 * everyone in, and a list that does not refuses everyone.
 */
export function restrictIpWarnings(
  restrict: readonly RestrictEntry[],
  trustProxy: TrustProxy,
): string[] {
  if (trustProxy === true && restrict.length)
    return [`restrict works on addresses, and ${FIRST_ADDRESS}`];
  if (trustProxy !== false) return [];
  return restrict.map(
    (entry, i) =>
      `restrict[${i}] limits ${entry.path} by address but trustProxy is off: behind a proxy every client has the proxy's address. Set trustProxy to the number of proxies.`,
  );
}

/** Startup warnings for the lists that open or close a path. */
export function ipWarnings(
  config: Pick<ResolvedConfig, 'allow' | 'restrict' | 'rateLimits' | 'rules' | 'trustProxy'>,
): string[] {
  return [
    ...allowKeyWarnings(config.allow),
    ...allowAllWarnings(config),
    ...patternWarnings(config),
    ...allowIpWarnings(config.allow, config.trustProxy),
    ...restrictIpWarnings(config.restrict, config.trustProxy),
  ];
}
