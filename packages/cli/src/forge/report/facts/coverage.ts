import type { Detector } from '@pengesa/core';
import { changesSince } from '../../lock/compare/compare.ts';
import { readLock } from '../../lock/lock.ts';
import { watches } from '../../lock/watched.ts';
import type { Signed } from '../../map/build.ts';
import type { MapWay } from '../../map/types.ts';

/** Who looks after a way in that may reach a dangerous call. */
export type State = 'watched' | 'check' | 'none' | 'job' | 'open';

/** In the order they are shown. */
export const STATES: Readonly<Record<State, string>> = {
  watched: 'Watched by a proved detector',
  check: 'A check of the caller is in sight',
  none: 'Answered: needs no detector',
  job: 'Started by the app itself',
  open: 'No detector, check or answer yet',
};

export interface Covered {
  way: MapWay;
  state: State;
}

/** The ways in somebody recorded as needing no detector, and that are still what they were. */
function answered(root: string, signed: readonly Signed[]): Set<string> {
  const lock = readLock(root);
  if (!lock) return new Set();
  const changed = new Set(changesSince(lock, signed).map(({ id }) => id));
  const given = Object.entries(lock.ways).filter(([id, { none }]) => none && !changed.has(id));
  return new Set(given.map(([id]) => id));
}

/**
 * Every way in that may reach a dangerous call, with who looks after it. A
 * detector without routes counts for none, as in `forge check --changed`.
 */
export function coverage(
  root: string,
  signed: readonly Signed[],
  proved: readonly Detector[],
): Covered[] {
  const none = answered(root, signed);
  const stateOf = (way: MapWay): State => {
    if (proved.some((detector) => watches(detector, way))) return 'watched';
    if (none.has(way.id)) return 'none';
    if (way.checks.length) return 'check';
    return way.kind === 'job' ? 'job' : 'open';
  };
  return signed.flatMap(({ way }) => (way.calls.length ? [{ way, state: stateOf(way) }] : []));
}
