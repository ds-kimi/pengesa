import type { Signed } from '../../map/build.ts';
import type { MapWay } from '../../map/types.ts';
import type { Lock } from '../lock.ts';
import { difference, nameOf } from './difference.ts';
import { callsOf, spreadSince, spreadText } from './shared.ts';
import { COMMON, counts, signaturesOf } from './signatures.ts';

/** One way in that is not what the lock says. */
export interface Change {
  id: string;
  kind: 'new' | 'changed';
  /** What is different, in words. */
  what: string[];
  /** The ways in with this id; none for the shared code. */
  ways: MapWay[];
  /** For the shared code: the ways in that now make a call only others made. What was said of them is old. */
  spread?: string[];
}

/** The ids whose recorded reason no longer stands. */
export const outdated = (changes: readonly Change[]): Set<string> =>
  new Set(changes.flatMap(({ id, spread = [] }) => [id, ...spread]));

/**
 * The ways in that are new or do something else since the lock. A call that
 * is gone, or a check that was added, is no reason to ask: the way in does
 * less than what was answered for. Neither is a call that is now shared by
 * many ways in, or no longer is, as long as each of them made it before.
 */
export function changesSince(lock: Lock, signed: readonly Signed[]): Change[] {
  const common = lock.ways[COMMON]?.calls ?? [];
  const spread = spreadSince(lock, signed);
  const locked = new Set(Object.values(lock.ways).flatMap(({ calls }) => calls));
  const everywhere = [...locked].filter((call) => !spread.has(call));
  return Object.entries(signaturesOf(signed)).flatMap(([id, now]): Change[] => {
    const isCommon = id === COMMON;
    const before = Object.hasOwn(lock.ways, id) ? lock.ways[id] : undefined;
    const known = new Set(isCommon ? everywhere : [...(before?.calls ?? []), ...common]);
    const ways = signed.flatMap(({ way }) => (way.id === id && counts(way) ? [way] : []));
    const what =
      before || isCommon
        ? difference(before ?? { calls: [], checks: [] }, now, known, ways.length)
        : callsOf(id, signed, common).map((call) => `call: ${nameOf(call)}`);
    if ((before || isCommon) && !what.length) return [];
    const others = now.calls.flatMap((call) => [...((locked.has(call) && spread.get(call)) || [])]);
    const found: Change = { id, kind: before ? 'changed' : 'new', what: [...new Set(what)], ways };
    if (!isCommon || !others.length) return [found];
    const spreadTo = [...new Set(others)].sort();
    return [{ ...found, what: [...found.what, spreadText(spreadTo)], spread: spreadTo }];
  });
}
