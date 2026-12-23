import { compileDetectors, type Detector } from '@pengesa/core';
import { type Loaded, loadDetectors } from '../check/load/load.ts';
import type { Signed } from '../map/build.ts';
import type { MapWay } from '../map/types.ts';
import { type Change, changesSince } from './compare/compare.ts';
import { LOCK_FILE, readLock } from './lock.ts';

/** A change with the detectors that name its route. Without one it needs an answer. */
export interface Watched extends Change {
  detectors: string[];
}

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

/** `/users/:id` as a request would have it, and `schedule mail` as the job `/mail`; `guardTool` runs a tool as a job. */
function pathOf({ kind, path }: MapWay): string {
  if (kind === 'job') return `/${encodeURIComponent(path.slice(path.indexOf(' ') + 1))}`;
  if (kind === 'tool') return `/${encodeURIComponent(path)}`;
  // Two segments for the rest of a path: a detector on `/files/*` does not watch all of `/files/a/b`.
  return path.replace(/\/\*[^/]*$/, '/x/x').replace(/:[^/]+|\*/g, 'x');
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
  return methods.some((method) => matches?.(method, pathOf(way), isJob) !== undefined);
}

export interface Changes {
  changes: Watched[];
  /** The detectors of the app, loaded. */
  loaded: Loaded[];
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
  return { changes, loaded, locked: Object.keys(lock.ways).length };
}
