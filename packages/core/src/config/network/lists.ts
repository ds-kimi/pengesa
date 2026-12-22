import { parseCidr } from '../../ip/cidr.ts';
import type { TrustProxy } from '../../ip/client.ts';
import { checkPathPattern } from '../../request/paths.ts';
import type { AllowEntry } from '../types.ts';
import { isObject, isStringList, show } from '../values.ts';

const DENY_KEYS = ['ips', 'users', 'userAgents'];

function allowEntryProblems(entry: unknown, where: string): string[] {
  if (!isObject(entry)) return [`${where} must be an object with path, ip and/or rules`];
  const { path, ip, rules } = entry;
  if (path === undefined && ip === undefined && rules === undefined) {
    return [`${where} is empty: it would turn every rule off for every request`];
  }
  const out: string[] = [];
  const pathError = typeof path === 'string' ? checkPathPattern(path) : 'must be a string';
  if (path !== undefined && pathError) out.push(`${where}.path ${pathError} (got ${show(path)})`);
  if (ip !== undefined && (typeof ip !== 'string' || !parseCidr(ip))) {
    out.push(`${where}.ip is not an address or CIDR (got ${show(ip)})`);
  }
  if (rules !== undefined && !isStringList(rules))
    out.push(`${where}.rules must be a list of rule ids`);
  return out;
}

export function readAllow(raw: unknown, problems: string[]): AllowEntry[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    problems.push('allow must be a list');
    return [];
  }
  const allow: AllowEntry[] = [];
  raw.forEach((entry: unknown, i: number) => {
    const found = allowEntryProblems(entry, `allow[${i}]`);
    problems.push(...found);
    if (!found.length) allow.push(entry as AllowEntry);
  });
  return allow;
}

export function readDeny(raw: unknown, problems: string[]): string[] {
  if (raw === undefined) return [];
  if (!isObject(raw)) {
    problems.push('deny must be an object like { ips: [...] }');
    return [];
  }
  const unknown = Object.keys(raw).filter((key) => !DENY_KEYS.includes(key));
  if (unknown.length) problems.push(`deny has unknown keys: ${unknown.join(', ')}`);
  if (raw.users !== undefined && !isStringList(raw.users))
    problems.push(`deny.users must be a list of user ids (got ${show(raw.users)})`);
  const agents = raw.userAgents;
  if (agents !== undefined && (!isStringList(agents) || agents.some((a) => !a.trim())))
    problems.push(`deny.userAgents must be a list of non-empty strings (got ${show(agents)})`);
  if (raw.ips === undefined) return [];
  if (!Array.isArray(raw.ips)) {
    problems.push('deny.ips must be a list');
    return [];
  }
  const ips: string[] = [];
  raw.ips.forEach((ip: unknown, i: number) => {
    if (typeof ip === 'string' && parseCidr(ip)) ips.push(ip);
    else problems.push(`deny.ips[${i}] is not an address or CIDR (got ${show(ip)})`);
  });
  return ips;
}

export function readTrustProxy(raw: unknown, problems: string[]): TrustProxy {
  if (raw === undefined) return false;
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0) return raw;
  if (Array.isArray(raw)) {
    const bad = raw.filter((x) => typeof x !== 'string' || !parseCidr(x));
    if (!bad.length) return raw as string[];
    problems.push(`trustProxy has entries that are not an address or CIDR: ${show(bad)}`);
    return false;
  }
  problems.push(
    `trustProxy must be true, false, a hop count or a list of CIDRs (got ${show(raw)})`,
  );
  return false;
}

/** What `trustProxy: true` means for a check on the address. */
export const FIRST_ADDRESS =
  'trustProxy: true takes the first address of X-Forwarded-For, which any client can write unless the proxy replaces the header (most add to it). Set trustProxy to the number of proxies.';

/**
 * Warnings for `allow` entries with an `ip` while `trustProxy` is off.
 * Behind a proxy every client then has the proxy's address, so the entry
 * matches every request through it. Not refused: such a config is valid
 * for an app that clients reach directly.
 */
export function allowIpWarnings(allow: readonly AllowEntry[], trustProxy: TrustProxy): string[] {
  if (trustProxy === true && allow.some((entry) => entry.ip !== undefined))
    return [`allow has entries by ip, and ${FIRST_ADDRESS}`];
  if (trustProxy !== false) return [];
  return allow.flatMap((entry, i) => {
    if (entry.ip === undefined) return [];
    const skipped = entry.rules
      ? `rules ${entry.rules.join(', ')} are skipped`
      : 'every rule, sink rules included, is skipped';
    return [
      `allow[${i}] matches ip ${entry.ip} but trustProxy is off: behind a proxy every client has the proxy's address, and ${skipped} for all of them. Set trustProxy to the number of proxies.`,
    ];
  });
}
