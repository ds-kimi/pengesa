import { type Compiled, compileDetectors, type Detector } from '@pengesa/core';
import type { MapWay } from '../map/types.ts';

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

const compiled = new WeakMap<Detector, Compiled['matches'] | undefined>();

/** The routes of `detector`, compiled once: it is asked about every way in. */
function routesOf(detector: Detector): Compiled['matches'] | undefined {
  if (compiled.has(detector)) return compiled.get(detector);
  const options = { config: { rules: {} }, now: () => 0, onError: () => {} };
  const matches = compileDetectors([detector], options)?.get(detector.on)?.[0]?.matches;
  compiled.set(detector, matches);
  return matches;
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
  const matches = routesOf(detector);
  const isJob = way.kind === 'job' || way.kind === 'tool';
  const methods = isJob ? ['JOB'] : way.method === 'ANY' ? METHODS : [way.method ?? 'GET'];
  return pathsOf(way).some((path) =>
    methods.some((method) => matches?.(method, path, isJob) !== undefined),
  );
}
