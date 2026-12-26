import type { Signed } from '../../map/build.ts';
import type { MapWay } from '../../map/types.ts';
import type { Lock, LockedWay } from '../lock.ts';
import { spreadSince, spreadText } from './shared.ts';
import { COMMON, counts, signaturesOf } from './signatures.ts';

/** One way in that is not what the lock says. */
export interface Change {
  id: string;
  kind: 'new' | 'changed';
  /** What is different, in words. */
  what: string[];
  /** The ways in with this id; none for the shared code. */
  ways: MapWay[];
}

/** `sql db.query 1f2e3d4c5b6a` without its digest, and `findInvoice()` for a call that leads to one. */
function nameOf(call: string): string {
  const name = call.slice(0, call.lastIndexOf(' '));
  return name.startsWith('uses ') ? `${name.slice(5)}()` : name;
}

function without(list: readonly string[], other: ReadonlySet<string>): string[] {
  return list.filter((item) => !other.has(item));
}

/** The checks that fewer of the `ways` ways in with one id make than before. One that is gone itself lost nothing. */
function checksGone(before: LockedWay, now: LockedWay, ways: number): string[] {
  const times = ({ checks }: LockedWay, name: string) => checks.filter((it) => it === name).length;
  return [...new Set(before.checks)].filter(
    (name) => times(now, name) < Math.min(times(before, name), ways),
  );
}

/** What is new in `now`. `known` holds the calls the lock has for it, here or in the shared code. */
function difference(
  before: LockedWay,
  now: LockedWay,
  known: ReadonlySet<string>,
  ways: number,
): string[] {
  const added = new Set(without(now.calls, known).map(nameOf));
  const gone = new Set(without(before.calls, new Set(now.calls)).map(nameOf));
  return [
    ...[...added].map((name) => `${gone.has(name) ? 'given something else' : 'new call'}: ${name}`),
    ...checksGone(before, now, ways).map((name) => `check gone: ${name}`),
  ];
}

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
        : now.calls.map((call) => `call: ${nameOf(call)}`);
    if ((before || isCommon) && !what.length) return [];
    const others = now.calls.flatMap((call) => [...((locked.has(call) && spread.get(call)) || [])]);
    if (isCommon && others.length) what.push(spreadText(new Set(others)));
    return [{ id, kind: before ? 'changed' : 'new', what: [...new Set(what)], ways }];
  });
}
