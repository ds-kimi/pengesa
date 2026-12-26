import type { Signed } from '../../map/build.ts';
import type { Lock, LockedWay } from '../lock.ts';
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
export function spreadText(ids: readonly string[]): string {
  const rest = ids.length - NAMED;
  return `now also in: ${ids.slice(0, NAMED).join(', ')}${rest > 0 ? ` and ${rest} more` : ''}`;
}

/** Every call the ways in named `id` make, shared or not, but those in `known`. */
export function callsOf(id: string, signed: readonly Signed[], known: readonly string[]): string[] {
  const made = signed.flatMap(({ way, signature }) =>
    way.id === id && counts(way) ? signature : [],
  );
  return [...new Set(made)].filter((call) => !known.includes(call)).sort();
}

/**
 * The calls an answer for `id` is about, `way` being what it is now. Those
 * that are shared by now and not in the lock are kept with it, or they would
 * be asked about again. One that spread to it is not: that is asked about as
 * shared code, and whoever answers here was not shown it.
 */
export function callsShown(
  id: string,
  way: LockedWay,
  lock: Lock,
  signed: readonly Signed[],
): string[] {
  if (id === COMMON) return way.calls;
  const spread = spreadSince(lock, signed);
  const made = callsOf(id, signed, lock.ways[COMMON]?.calls ?? []);
  return made.filter((call) => way.calls.includes(call) || !spread.get(call)?.has(id));
}
