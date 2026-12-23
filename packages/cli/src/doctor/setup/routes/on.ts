import { compilePathPattern } from '@pengesa/core';
import type { StatusSnapshot } from '@pengesa/node/internal';

type Route = NonNullable<StatusSnapshot['routes']>[number];

export const segmentsOf = (path: string): string[] => path.split('/').filter(Boolean);

/**
 * Whether a route of the inventory is on `pattern`. The inventory writes ids
 * as `:id`, so a segment with a digit in it stands for any.
 */
export function isOn(pattern: string, route: Route, methods?: readonly string[]): boolean {
  const loose = segmentsOf(pattern).map((s) => (s[0] === ':' || /\d/.test(s) ? '*' : s));
  if (methods && !methods.some((method) => method.toUpperCase() === route.method)) return false;
  return callsOf(route.path).some(compilePathPattern(`/${loose.join('/')}`));
}

/** The path, and each call of a tRPC batch in it: `/api/trpc/user.me,post.list` is two. */
function callsOf(path: string): string[] {
  const start = path.lastIndexOf('/') + 1;
  const names = path.slice(start).split(',').filter(Boolean);
  return names.length > 1 ? [path, ...names.map((name) => path.slice(0, start) + name)] : [path];
}

/**
 * Whether a request came on this path. A long batch is `:id` in the inventory:
 * which calls it held is not known, so any path beside it may have been asked.
 */
export function wasAsked(
  { path, methods }: { path: string; methods?: readonly string[] | undefined },
  routes: readonly Route[],
): boolean {
  const batches = routes.filter(({ path: seen }) => /trpc/i.test(seen) && seen.endsWith('/:id'));
  return (
    routes.some((route) => isOn(path, route, methods)) ||
    batches.some((route) => isOn(route.path, { ...route, path }))
  );
}
