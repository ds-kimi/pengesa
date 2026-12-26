import { blindSpots, frameworksOf } from './blind.ts';
import { uncalled, usesOf } from './calls/named.ts';
import { type App, loadApp } from './modules/load.ts';
import { reachOf } from './reach/reach.ts';
import type { Known } from './reach/signature.ts';
import type { ForgeMap, MapWay } from './types.ts';
import { sharedFiles, unitsOf } from './units.ts';
import { handedOver, unlisted } from './unlisted.ts';
import { actionWays } from './ways/actions.ts';
import { runsAs } from './ways/guarded/runs-as.ts';
import { httpWays } from './ways/http/http.ts';
import { jobWays } from './ways/jobs.ts';
import { nextWays } from './ways/next/next.ts';
import { proxiesOf } from './ways/next/proxy.ts';
import { patternOf } from './ways/pattern.ts';
import { toolWays } from './ways/tools/tools.ts';
import type { Way } from './ways/way.ts';

const ORDER = ['route', 'action', 'page', 'job', 'tool'];

/** A way in with the digests that tell whether it still does the same; see `signatureOf`. */
export interface Signed {
  way: MapWay;
  signature: string[];
}

/** The jobs of pengesa this way in runs as. A route is known by its request. */
function guardsOf(app: App, { kind, path, starts, guard }: Way): string[] {
  if (kind !== 'job' && kind !== 'tool') return [];
  // `process mail`: the queue's name without the call's.
  const name = kind === 'job' ? path.slice(path.indexOf(' ') + 1) : path;
  return [...new Set([...(guard === undefined ? [] : [guard]), ...runsAs(app, starts, name)])];
}

function describe(app: App, way: Way, known: Known): Signed {
  const { calls, checks, files, signature } = reachOf(app, way.starts, known);
  const { kind, method, file, line, answeredBy } = way;
  // A line break in the name of a route would write a line of its own in every list.
  const path = way.path.replace(/\s+/g, ' ');
  const pattern = patternOf(way);
  const guards = guardsOf(app, way);
  const described: MapWay = {
    id: method ? `${method} ${path}` : `${kind} ${path}`,
    kind,
    ...(method && { method }),
    path,
    ...(pattern && { pattern }),
    file,
    line,
    ...(guards.length && { runsAs: guards }),
    calls,
    checks: [...new Set([...way.before, ...checks])],
    files: [...new Set([file, ...files])],
    ...(answeredBy && !calls.length && { answeredBy }),
  };
  return { way: described, signature };
}

function waysOf(app: App, http: readonly Way[]): Way[] {
  const found = [...app.modules.values()].flatMap((module) => [
    ...nextWays(app, module),
    ...actionWays(app, module),
    ...jobWays(app, module),
    ...toolWays(app, module),
  ]);
  return [...found, ...http].sort(
    (a, b) =>
      ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) ||
      a.path.localeCompare(b.path) ||
      (a.method ?? '').localeCompare(b.method ?? '') ||
      a.file.localeCompare(b.file) ||
      a.line - b.line,
  );
}

/** What the map was made from, for the lock and the report. */
export interface Built {
  map: ForgeMap;
  /** What `pengesa/map.lock.json` keeps of each way in. */
  signed: Signed[];
  /** `map.blind` without the names of files and packages. */
  unnamed: string[];
}

/** `buildMap`, with what it leaves out. */
export function buildSigned(root: string, name: string): Built {
  const app = loadApp(root);
  const known: Known = new Map();
  const http = httpWays(app);
  const signed = waysOf(app, http.ways).map((way) => describe(app, way, known));
  const ways = signed.map(({ way }) => way);
  const modules = [...app.modules.values()];
  const before = proxiesOf(app, modules, known);
  http.middleware.push(...before.map(({ whole }) => whole));
  const shared = sharedFiles(ways);
  const lines = modules.reduce((sum, { source }) => sum + source.text.split('\n').length, 0);
  const proxies = before.map(({ proxy }) => proxy);
  const named = usesOf(app, ways, proxies);
  const missed = [...uncalled(named), ...unlisted(app, http, known), ...handedOver(ways)];
  const spots = [...missed, ...blindSpots(app)];
  const map: ForgeMap = {
    schema: 1,
    app: { name, frameworks: frameworksOf(app) },
    read: { files: modules.length, lines, tooLarge: app.tooLarge, stopped: app.stopped },
    ways,
    proxies,
    ...(named.length && { named }),
    shared,
    units: unitsOf(app, ways, shared),
    blind: spots.map(({ line }) => line),
  };
  return { map, signed, unnamed: spots.map(({ line, unnamed }) => unnamed ?? line) };
}

/** Reads the app at `root` and maps its ways in to the dangerous calls they may reach. */
export function buildMap(root: string, name: string): ForgeMap {
  return buildSigned(root, name).map;
}
