import { JOB_METHOD } from '../../events/event.ts';
import { compilePathPattern, INNER_SLASH } from '../../request/paths.ts';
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

/** True for a request one of `routes` names. */
export function matchRoutes(routes: readonly string[]): (method: string, path: string) => boolean {
  const compiled = routes.map(compileRoute);
  return (method, path) => compiled.some((match) => match(method, path) !== undefined);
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
