import { blindSpots, frameworksOf } from './blind.ts';
import { type App, loadApp } from './modules/load.ts';
import { nextProxy } from './proxy.ts';
import { type Known, reachOf } from './reach/reach.ts';
import type { ForgeMap, MapWay } from './types.ts';
import { sharedFiles, unitsOf } from './units.ts';
import { actionWays } from './ways/actions.ts';
import { httpWays } from './ways/http/http.ts';
import { jobWays } from './ways/jobs.ts';
import { nextWays } from './ways/next.ts';
import { nodeAt, type Way } from './ways/way.ts';

const ORDER = ['route', 'action', 'page', 'job'];

/** `/users/:id` as a detector writes it: `/users/*`. */
function patternOf({ method, path }: Way): string | undefined {
  if (!method) return undefined;
  return `${method === 'ANY' ? '' : `${method} `}${path.replace(/:[^/]+/g, '*')}`;
}

function describe(app: App, way: Way, known: Known): MapWay {
  const { calls, checks, files } = reachOf(app, way.starts, known);
  const { kind, method, path, file, line, answeredBy } = way;
  const pattern = patternOf(way);
  return {
    id: method ? `${method} ${path}` : `${kind} ${path}`,
    kind,
    ...(method && { method }),
    path,
    ...(pattern && { pattern }),
    file,
    line,
    calls,
    checks: [...new Set([...way.before, ...checks])],
    files: [...new Set([file, ...files])],
    ...(answeredBy && !calls.length && { answeredBy }),
  };
}

function waysOf(app: App): Way[] {
  const found = [...app.modules.values()].flatMap((module) => [
    ...nextWays(app, module),
    ...actionWays(module),
    ...jobWays(app, module),
  ]);
  return [...found, ...httpWays(app)].sort(
    (a, b) =>
      ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) ||
      a.path.localeCompare(b.path) ||
      (a.method ?? '').localeCompare(b.method ?? '') ||
      a.file.localeCompare(b.file) ||
      a.line - b.line,
  );
}

/** Reads the app at `root` and maps its ways in to the dangerous calls they may reach. */
export function buildMap(root: string, name: string): ForgeMap {
  const app = loadApp(root);
  const known: Known = new Map();
  const ways = waysOf(app).map((way) => describe(app, way, known));
  const modules = [...app.modules.values()];
  const proxies = modules.flatMap((module) => {
    const proxy = nextProxy(module);
    if (!proxy) return [];
    const whole = nodeAt(module, 'proxy', { from: 0, to: module.source.toks.length - 1 });
    return [{ ...proxy, checks: reachOf(app, [whole], known).checks }];
  });
  const shared = sharedFiles(ways);
  const lines = modules.reduce((sum, { source }) => sum + source.text.split('\n').length, 0);
  return {
    schema: 1,
    app: { name, frameworks: frameworksOf(app) },
    read: { files: modules.length, lines, tooLarge: app.tooLarge, stopped: app.stopped },
    ways,
    proxies,
    shared,
    units: unitsOf(app, ways, shared),
    blind: blindSpots(app, ways),
  };
}
