import { compileDetectors, type Detector } from '@pengesa/core';
import { type Loaded, loadDetectors } from '../check/load/load.ts';
import type { Signed } from '../map/build.ts';
import type { MapWay } from '../map/types.ts';
import { readSettings } from '../settings.ts';
import { type Change, changesSince } from './compare/compare.ts';
import { counts } from './compare/signatures.ts';
import { LOCK_FILE, readLock } from './lock.ts';

/** A change with the detectors that name its route. Without one it needs an answer. */
export interface Watched extends Change {
  detectors: string[];
}

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

/**
 * `/users/:id` as a request would have it. A job or a tool has the names pengesa runs it
 * under: with no `guardJob` or `guardTool` around it, no detector on `JOB /name` is asked.
 */
function pathsOf({ kind, path, runsAs = [] }: MapWay): string[] {
  if (kind === 'job' || kind === 'tool')
    return runsAs.map((name) => `/${encodeURIComponent(name)}`);
  // Two segments for the rest of a path: a detector on `/files/*` does not watch all of `/files/a/b`.
  return [path.replace(/\/\*[^/]*$/, '/x/x').replace(/:[^/]+|\*/g, 'x')];
}

/**
 * True when a route of `detector` is this way in, and it looks at the request
 * or at a kind of call made there: one for queries says nothing about a
 * command. One without routes watches a table or a host everywhere, which
 * says nothing about whether this route needs more.
 */
export function watches(detector: Detector, way: MapWay): boolean {
  if (!detector.routes || way.kind === 'action') return false;
  if (detector.on !== 'request' && !way.calls.some(({ kind }) => kind === detector.on))
    return false;
  const compiled = compileDetectors([detector], {
    config: { rules: {} },
    now: () => 0,
    onError: () => {},
  });
  const matches = compiled?.get(detector.on)?.[0]?.matches;
  const isJob = way.kind === 'job' || way.kind === 'tool';
  const methods = isJob ? ['JOB'] : way.method === 'ANY' ? METHODS : [way.method ?? 'GET'];
  return pathsOf(way).some((path) =>
    methods.some((method) => matches?.(method, path, isJob) !== undefined),
  );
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
