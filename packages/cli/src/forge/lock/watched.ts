import { type Loaded, loadDetectors } from '../check/load/load.ts';
import type { Signed } from '../map/build.ts';
import { readSettings } from '../settings.ts';
import { type Change, changesSince } from './compare/compare.ts';
import { counts } from './compare/signatures.ts';
import { LOCK_FILE, readLock } from './lock.ts';
import { watches } from './watches.ts';

/** A change with the detectors that name its route. Without one it needs an answer. */
export interface Watched extends Change {
  detectors: string[];
}

export interface Changes {
  changes: Watched[];
  /** The detectors of the app, loaded. */
  loaded: Loaded[];
  /**
   * Checks named in `pengesa/forge.json` that the code calls and the lock holds
   * nowhere: until it is taken again, nothing tells when one of them goes.
   */
  unlocked: string[];
  /** How many ways in the lock holds. */
  locked: number;
}

/** What changed since the lock, and which detectors in use watch it. Throws without a lock. */
export async function changedWays(root: string, signed: readonly Signed[]): Promise<Changes> {
  const lock = readLock(root);
  if (!lock) throw new Error(`no ${LOCK_FILE} to compare with. Run pengesa forge map --lock once.`);
  const loaded = await loadDetectors(root);
  const changes = changesSince(lock, signed).map((change) => {
    const detectors = loaded.filter(
      ({ detector, wired }) =>
        wired && detector && change.ways.some((way) => watches(detector, way)),
    );
    return { ...change, detectors: detectors.map(({ id }) => id) };
  });
  const held = new Set(Object.values(lock.ways).flatMap(({ checks }) => checks));
  const seen = new Set(signed.flatMap(({ way }) => (counts(way) ? way.checks : [])));
  const unlocked = readSettings(root).checks.filter((name) => seen.has(name) && !held.has(name));
  return { changes, loaded, unlocked, locked: Object.keys(lock.ways).length };
}
