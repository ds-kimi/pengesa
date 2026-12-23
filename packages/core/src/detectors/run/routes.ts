import { JOB_METHOD } from '../../events/event.ts';
import { compilePathPattern } from '../../request/paths.ts';
import { callsOf } from '../../request/readings/guarded.ts';
import { INNER_SLASH, literalPath, pathReadings } from '../../request/readings/readings.ts';
import type { NormalizedRequest } from '../../request/types.ts';
import type { Detector } from '../types.ts';
import { splitRoute } from '../validate.ts';

/** The `:name` segments of the route that matched, or undefined when none did. */
export type RouteMatch = (
  method: string,
  path: string,
  job?: boolean,
) => Readonly<Record<string, string>> | undefined;

const NONE: Readonly<Record<string, string>> = Object.freeze({});

/** One route as a matcher that also reads its `:name` segments. */
function compileRoute(route: string): RouteMatch {
  const { method, path: pattern } = splitRoute(route) as { method?: string; path: string };
  const segments = pattern.split('/').filter(Boolean);
  const names = segments.flatMap((s, i) => (/^:./.test(s) ? [[s.slice(1), i] as const] : []));
  const matches = compilePathPattern(`/${segments.map((s) => (s[0] === ':' ? '*' : s)).join('/')}`);
  return (called, path) => {
    // A HEAD request runs the handler of GET.
    const same =
      method === undefined || method === called || (method === 'GET' && called === 'HEAD');
    if (!same || !matches(path)) return undefined;
    if (!names.length) return NONE;
    const parts = path.split('/').filter(Boolean);
    return Object.fromEntries(
      names.map(([name, at]) => [name, (parts[at] ?? '').replaceAll(INNER_SLASH, '/')]),
    );
  };
}

/**
 * Where a detector runs. Its routes are for requests; a job runs it when
 * `jobs` is set, unless some `JOB` routes name other jobs.
 */
export function compileRoutes(detector: Detector): RouteMatch {
  const { routes = [], jobs = false } = detector;
  const isJob = (route: string) => splitRoute(route)?.method === JOB_METHOD;
  const forJobs = routes.filter(isJob).map(compileRoute);
  const forRequests = routes.filter((route) => !isJob(route)).map(compileRoute);
  return (method, path, job) => {
    if (job && !jobs) return undefined;
    const list = job ? forJobs : forRequests;
    if (!(job ? forJobs : routes).length) return NONE;
    for (const match of list) {
      const params = match(method, path);
      if (params) return params;
    }
    return undefined;
  };
}

/** Every detector asks on every call, for the same few paths. */
const readings = new WeakMap<NormalizedRequest, readonly string[]>();

const UP = new RegExp(`${INNER_SLASH}\\.\\.(?:${INNER_SLASH}|/|$)`);

/**
 * The readings of a path, the one that says what the application is given
 * first. A client that sends `/invoices/7%2F..%2Fx` is on `x` once `..` is
 * resolved, while a router that splits before it decodes hands over all of
 * the segment, and `parseInt(params.id)` reads 7. The calls of a tRPC batch
 * come last: a route that names the whole address is given all of it.
 */
export function routerPaths(request: NormalizedRequest): readonly string[] {
  const known = readings.get(request);
  if (known) return known;
  const { rawPath } = request;
  const all = pathReadings(rawPath);
  const literal = all.length > 1 ? literalPath(rawPath) : '';
  const calls = callsOf(request).paths;
  const paths = [...(UP.test(literal) ? [literal] : []), ...all, ...calls];
  readings.set(request, paths);
  return paths;
}
