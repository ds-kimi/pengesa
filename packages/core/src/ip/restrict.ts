import type { RestrictEntry } from '../config/types.ts';
import { compilePathPattern } from '../request/paths.ts';
import { IpList } from './cidr.ts';
import type { ParsedIp } from './parse.ts';

/** The `restrict` entry a request breaks, or undefined. */
export type RestrictCheck = (paths: readonly string[], ip: ParsedIp) => RestrictEntry | undefined;

/**
 * Compiles `restrict`. Any reading of the path counts (see `pathReadings`),
 * and any call of a tRPC batch, so neither an encoded `..` or `/` nor a call
 * put in front steps around a restricted path. Every matching entry must hold
 * the address.
 */
export function compileRestrict(entries: readonly RestrictEntry[]): RestrictCheck {
  const compiled = entries.map((entry) => ({
    entry,
    path: compilePathPattern(entry.path),
    ips: new IpList(entry.ips),
  }));
  return (paths, ip) => compiled.find((c) => paths.some(c.path) && !c.ips.has(ip))?.entry;
}
