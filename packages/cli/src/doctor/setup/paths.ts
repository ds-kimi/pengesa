import { compilePathPattern } from '@pengesa/core';
import type { StatusSnapshot } from '@pengesa/node/internal';
import type { Line } from '../../output.ts';

type Route = NonNullable<StatusSnapshot['routes']>[number];

/** The inventory stops at this many routes, and then proves nothing about one that is missing. */
const FULL = 500;

const segmentsOf = (path: string) => path.split('/').filter(Boolean);

/**
 * Whether a route of the inventory is on `pattern`. The inventory writes ids
 * as `:id`, so a segment with a digit in it stands for any.
 */
function isOn(pattern: string, route: Route, methods?: readonly string[]): boolean {
  const loose = segmentsOf(pattern).map((s) => (s[0] === ':' || /\d/.test(s) ? '*' : s));
  if (methods && !methods.some((method) => method.toUpperCase() === route.method)) return false;
  return compilePathPattern(`/${loose.join('/')}`)(route.path);
}

/** A setting that works on a path only, with the words that show it. */
function onPaths({ config, detectors = [] }: StatusSnapshot) {
  const limits = (config.rateLimits ?? []).flatMap(({ path, methods }, i) =>
    path === undefined ? [] : [{ name: `rateLimits[${i}] (${path})`, paths: [{ path, methods }] }],
  );
  const closed = (config.restrict ?? []).map(({ path }, i) => ({
    name: `restrict[${i}] (${path})`,
    paths: [{ path, methods: undefined }],
  }));
  const own = detectors.flatMap(({ id, routes }) => {
    const asked = (routes ?? []).filter((route) => !route.startsWith('JOB '));
    if (!asked.length) return [];
    const paths = asked.map((route) => {
      const [path = '', method] = route.split(/\s+/).reverse();
      return { path, methods: method ? [method] : undefined };
    });
    return [{ name: `${id} (${asked.join(', ')})`, paths }];
  });
  return [...limits, ...closed, ...own];
}

/** Settings for a path on which no request came: a typing error looks just like a quiet route. */
export function unseenPathLines(snapshot: StatusSnapshot): Line[] {
  const routes = snapshot.routes ?? [];
  if (snapshot.mode === 'off' || !routes.length || routes.length >= FULL) return [];
  const names = onPaths(snapshot)
    .filter(
      ({ paths }) =>
        !paths.some(({ path, methods }) => routes.some((route) => isOn(path, route, methods))),
    )
    .map(({ name }) => name);
  if (!names.length) return [];
  return [
    {
      level: 'note',
      text: `no request came yet on the path of ${names.join(', ')}. Use that part of the app and run doctor again; if it is still here, the path is not the one clients ask for, and the setting does nothing.`,
    },
  ];
}

/** `restrict` on one page, while a page below it was served to everybody. */
export function openBelowLines({ config, routes = [], mode }: StatusSnapshot): Line[] {
  const list = config.restrict ?? [];
  if (mode === 'off') return [];
  return list.flatMap(({ path }, i): Line[] => {
    if (path.endsWith('**') || !segmentsOf(path).length) return [];
    const open = routes.find(
      (route) =>
        route.statuses['2xx'] &&
        segmentsOf(route.path).length > segmentsOf(path).length &&
        isOn(`${path.replace(/\/$/, '')}/**`, route) &&
        !list.some((other) => isOn(other.path, route)),
    );
    if (!open) return [];
    const text = `restrict[${i}] closes ${path} and nothing below it: ${open.path} is open to every address. To close both, write ${path.replace(/\/$/, '')}/**.`;
    return [{ level: 'note', text }];
  });
}
