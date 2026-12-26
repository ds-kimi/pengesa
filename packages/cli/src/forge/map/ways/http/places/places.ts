import { joinPath } from '../../way.ts';
import type { Guard } from '../mounts.ts';
import type { Tree } from './tree.ts';

const MAX_DEPTH = 8;

/** Where a route stands: the file and token of the code that adds it, and its path so far. */
export interface Spot {
  file: string;
  at: number;
  path: string;
  /** As in `Given`. */
  given: number;
}

/** The checks put on `router` before the code at `spot`, for the path it answers. */
function checksOn({ guards }: Tree, router: string, spot: Spot): string[] {
  const isBefore = ({ file, at, given = 0 }: Guard) =>
    given === spot.given
      ? // Nothing says in which order two files run: a check from another file is taken as before.
        file !== spot.file || at < spot.at
      : given > spot.given;
  const covers = ({ prefix, isExact }: Guard) => {
    const own = joinPath(prefix);
    if (!prefix || own === '/') return !isExact || spot.path === '/';
    return isExact ? spot.path === own : `${spot.path}/`.startsWith(`${own}/`);
  };
  const before = guards.filter((one) => one.router === router && isBefore(one) && covers(one));
  return before.flatMap(({ names }) => names);
}

/** The full paths of a route, one for each place its router is mounted, with the checks on the way. */
export function* placesOf(
  tree: Tree,
  router: string,
  spot: Spot,
  depth = 0,
): Generator<{ path: string; before: string[] }> {
  const own = checksOn(tree, router, spot);
  const path = joinPath(tree.bases.get(router) ?? '', spot.path);
  const parents = depth > MAX_DEPTH ? [] : tree.mounts.filter(({ child }) => child === router);
  if (!parents.length) yield { path, before: own };
  for (const { parent, prefix, file, at, given = 0 } of parents) {
    // One further: a check given in the same call as the router runs before it.
    const above = { file, at: at + 1, path: joinPath(prefix, path), given };
    for (const place of placesOf(tree, parent, above, depth + 1))
      yield { path: place.path, before: [...place.before, ...own] };
  }
}
