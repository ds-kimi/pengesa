import type { AllowEntry } from '../config/types.ts';
import { IpList } from '../ip/cidr.ts';
import type { ParsedIp } from '../ip/parse.ts';
import { compilePathPattern } from '../request/paths.ts';

/** Rules skipped for one request: every rule, or a set of ids. */
export type Skips = 'all' | ReadonlySet<string>;

interface CompiledEntry {
  path: ((path: string) => boolean) | undefined;
  ip: IpList | undefined;
  rules: readonly string[] | undefined;
}

function compileEntry(entry: AllowEntry): CompiledEntry {
  return {
    path: entry.path === undefined ? undefined : compilePathPattern(entry.path),
    ip: entry.ip === undefined ? undefined : new IpList([entry.ip]),
    rules: entry.rules,
  };
}

/**
 * Compiles the allow list into a function that says which rules a request
 * skips. Paths match the canonical path, so encoded `..` cannot reach an
 * allowed prefix from outside.
 */
export function compileAllow(
  entries: readonly AllowEntry[],
): (path: string, ip: ParsedIp | null) => Skips {
  const compiled = entries.map(compileEntry);
  return (path, ip) => {
    const skipped = new Set<string>();
    for (const entry of compiled) {
      if (entry.path && !entry.path(path)) continue;
      if (entry.ip && !entry.ip.has(ip)) continue;
      if (!entry.rules) return 'all';
      for (const id of entry.rules) skipped.add(id);
    }
    return skipped;
  };
}

export function isSkipped(skips: Skips, ruleId: string): boolean {
  return skips === 'all' || skips.has(ruleId);
}
