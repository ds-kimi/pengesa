import { isObject, show } from '../config/values.ts';
import { JOB_METHOD } from '../events/event.ts';
import { checkPathPattern } from '../request/paths.ts';
import type { DetectorKind } from './types.ts';

const ID = /^app(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)+$/;
const KINDS: Readonly<Record<DetectorKind, true>> = {
  request: true,
  sql: true,
  mongo: true,
  shell: true,
  file: true,
  outbound: true,
};
const ROUTE = /^(?:([A-Z]+) )?(\/(?:.*\S)?)$/;
// Signs of another router: `[id]`, `{id}`, `:id?`, `:id(\\d+)`. Taken as text, they match nothing.
const FOREIGN = /[[\]{}()?]|\/:[^/]*[^\w/-]/;

/** Splits `'GET /a/*'`; undefined when it is not a route. */
export function splitRoute(route: unknown): { method?: string; path: string } | undefined {
  const [, method, path] = (typeof route === 'string' && ROUTE.exec(route)) || [];
  if (path === undefined) return undefined;
  return method === undefined ? { path } : { method, path };
}

function routeProblem(route: unknown): string | undefined {
  const split = splitRoute(route);
  if (!split) return `route ${show(route)} must look like "GET /path" or "/path"`;
  const problem = checkPathPattern(split.path);
  if (problem) return `route ${show(route)}: ${problem}`;
  if (split.path.includes('%')) return `route ${show(route)}: write the path decoded, without "%"`;
  if (split.method === JOB_METHOD || !FOREIGN.test(split.path)) return undefined;
  return `route ${show(route)}: a segment that changes is written ":id", and is always there`;
}

/** What is wrong with one detector, without its name. */
function problemsOf(raw: Record<string, unknown>): string[] {
  const problems: string[] = [];
  const { on, routes, jobs, check } = raw;
  if (typeof on !== 'string' || !Object.hasOwn(KINDS, on))
    problems.push(`on must be one of ${Object.keys(KINDS).join(', ')} (got ${show(on)})`);
  if (typeof raw.why !== 'string' || !raw.why.trim())
    problems.push('why must say what goes wrong without it');
  if (jobs !== undefined && typeof jobs !== 'boolean') problems.push('jobs must be true or false');
  if (jobs === true && on === 'request') problems.push('a job has no request: leave jobs out');
  if (routes !== undefined && (!Array.isArray(routes) || !routes.length))
    problems.push('routes must be a list with at least one route, or left out');
  else for (const route of routes ?? []) problems.push(routeProblem(route) ?? '');
  if (
    jobs !== true &&
    Array.isArray(routes) &&
    routes.some((r) => splitRoute(r)?.method === JOB_METHOD)
  )
    problems.push('a "JOB" route needs jobs: true');
  if (typeof check !== 'function') problems.push('check must be a function');
  else if (Object.prototype.toString.call(check) === '[object AsyncFunction]')
    problems.push('check must be synchronous: the call it checks does not wait');
  return problems.filter(Boolean);
}

/**
 * Every problem with a list of detectors, each naming the detector. `rules`
 * are the settings of the config: one for an `app.` id that no detector has
 * is a typo that would leave the real one in monitor.
 */
export function checkDetectors(list: unknown, rules: Readonly<Record<string, unknown>>): string[] {
  if (!Array.isArray(list)) return ['detectors must be a list'];
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const [index, raw] of list.entries()) {
    const id = isObject(raw) ? raw.id : undefined;
    const name = typeof id === 'string' && id ? `detector "${id}"` : `detectors[${index}]`;
    if (!isObject(raw)) problems.push(`${name} must come from defineDetector`);
    else if (typeof id !== 'string' || !ID.test(id))
      problems.push(`${name}: id must be "app." and lowercase words joined by "." or "-"`);
    else if (ids.has(id)) problems.push(`${name} is listed twice`);
    if (typeof id === 'string') ids.add(id);
    if (isObject(raw)) problems.push(...problemsOf(raw).map((problem) => `${name}: ${problem}`));
  }
  const unknown = Object.keys(rules).filter((id) => id.startsWith('app.') && !ids.has(id));
  return [...problems, ...unknown.map((id) => `rules["${id}"]: no detector has this id`)];
}
