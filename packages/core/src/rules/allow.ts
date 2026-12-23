import type { AllowEntry } from '../config/types.ts';
import { IpList } from '../ip/cidr.ts';
import type { ParsedIp } from '../ip/parse.ts';
import { compilePathPattern, EVERY_PATH } from '../request/paths.ts';
import { batchOf } from '../request/readings/batch.ts';
import { openingReadings } from '../request/readings/opening.ts';
import type { NormalizedRequest } from '../request/types.ts';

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
 * skips. Every reading of the path as it was sent must match, and every call
 * of a tRPC batch, so neither an encoded `..` nor an encoded letter nor a
 * comma opens another route.
 */
export function compileAllow(
  entries: readonly AllowEntry[],
): (request: NormalizedRequest, ip: ParsedIp | null) => Skips {
  const compiled = entries.map(compileEntry);
  return (request, ip) => {
    const skipped = new Set<string>();
    const calls = compiled.length ? batchOf(request).paths : [];
    const paths = compiled.length ? [...openingReadings(request.rawPath), ...calls] : [];
    const unknown = calls.includes(EVERY_PATH);
    for (const entry of compiled) {
      if (entry.path && (unknown || !paths.every(entry.path))) continue;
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
