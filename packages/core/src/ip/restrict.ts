import type { RestrictEntry } from '../config/types.ts';
import { compilePathPattern } from '../request/paths.ts';
import { IpList } from './cidr.ts';
import type { ParsedIp } from './parse.ts';

/** The `restrict` entry a request breaks, or undefined. */
export type RestrictCheck = (path: string, ip: ParsedIp) => RestrictEntry | undefined;

/**
 * Compiles `restrict`. Paths match the canonical path, so an encoded `..`
 * cannot step around a restricted prefix. Every matching entry must hold
 * the address.
 */
export function compileRestrict(entries: readonly RestrictEntry[]): RestrictCheck {
  const compiled = entries.map((entry) => ({
    entry,
    path: compilePathPattern(entry.path),
    ips: new IpList(entry.ips),
  }));
  return (path, ip) => compiled.find((c) => c.path(path) && !c.ips.has(ip))?.entry;
}
