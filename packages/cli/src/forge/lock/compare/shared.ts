import type { Signed } from '../../map/build.ts';
import type { Lock } from '../lock.ts';
import { COMMON, counts } from './signatures.ts';

const NAMED = 3;

/**
 * The calls that the lock has for some ways in and that others, which are in
 * the lock without them, now make as well, each with the names of those.
 * What the lock has as shared was answered for wherever it is made.
 */
export function spreadSince(lock: Lock, signed: readonly Signed[]): Map<string, Set<string>> {
  const common = new Set(lock.ways[COMMON]?.calls);
  const spread = new Map<string, Set<string>>();
  for (const { way, signature } of signed) {
    const before = Object.hasOwn(lock.ways, way.id) ? lock.ways[way.id] : undefined;
    if (!before || !counts(way)) continue;
    const known = new Set(before.calls);
    for (const call of signature)
      if (!known.has(call) && !common.has(call))
        spread.set(call, (spread.get(call) ?? new Set()).add(way.id));
  }
  return spread;
}

/** `now also in: GET /a, GET /b and 4 more`. */
export function spreadText(ids: ReadonlySet<string>): string {
  const names = [...ids].sort();
  const rest = names.length - NAMED;
  return `now also in: ${names.slice(0, NAMED).join(', ')}${rest > 0 ? ` and ${rest} more` : ''}`;
}
