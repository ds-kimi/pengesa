import type { App } from '../../../../modules/load.ts';
import type { Guard, Mount } from '../../mounts.ts';
import { copiesIn } from './fresh.ts';

interface Given {
  /** How many functions further in it was put on the router: what is further in ran first. */
  given?: number;
}

interface Tree<Route> {
  routes: Route[];
  mounts: Mount[];
  guards: Guard[];
  bases: Map<string, string>;
}

/** What `list` holds for the routers in `line`, as put on the first of them. */
function along<T extends Given>(
  line: readonly string[],
  list: ReadonlyMap<string, T[]>,
  as: (router: string) => Partial<T>,
): T[] {
  return line.flatMap((router, i) =>
    i
      ? (list.get(router) ?? []).map((one) => ({ ...one, ...as(line[0] as string), given: i }))
      : [],
  );
}

/** `list` by the router that `routerOf` says each of it belongs to. */
export function byRouter<T>(list: readonly T[], routerOf: (one: T) => string): Map<string, T[]> {
  const found = new Map<string, T[]>();
  for (const one of list) {
    const together = found.get(routerOf(one)) ?? [];
    found.set(routerOf(one), together);
    together.push(one);
  }
  return found;
}

/** `key`, and the routers it was made from, the nearest first. */
function lineOf(app: App, key: string): string[] {
  const copies = copiesIn(app);
  const line = new Set([key]);
  for (const one of line) {
    const from = copies.get(one);
    if (from !== undefined) line.add(from);
  }
  return [...line];
}

/** The router as the function that makes it has it, for one that a call of it gave. */
export const originOf = (app: App, key: string): string => lineOf(app, key).at(-1) as string;

/**
 * Puts on every router that a function of the app made what the function
 * gives each of them. What it holds is then listed there, and no longer alone.
 */
export function placeCopies<Route extends Given & { router: string }>(
  app: App,
  tree: Tree<Route>,
): void {
  const routes = byRouter(tree.routes, ({ router }) => router);
  const guards = byRouter(tree.guards, ({ router }) => router);
  const mounts = byRouter(tree.mounts, ({ parent }) => parent);
  const mounted = new Set(tree.mounts.map(({ child }) => child));
  const origins = new Set<string>();
  const bases = new Map<string, string>();
  const used = new Set([...routes.keys(), ...guards.keys(), ...mounts.keys(), ...mounted]);
  for (const key of copiesIn(app).keys()) {
    // Asked about on the way to something else, and no router of the app.
    if (!used.has(key)) continue;
    const line = lineOf(app, key);
    tree.routes.push(...along(line, routes, (router) => ({ router }) as Partial<Route>));
    tree.guards.push(...along(line, guards, (router) => ({ router })));
    tree.mounts.push(...along(line, mounts, (parent) => ({ parent })));
    bases.set(key, line.map((one) => tree.bases.get(one) ?? '').join(''));
    for (const one of line.slice(1)) if (!mounted.has(one)) origins.add(one);
  }
  for (const [key, base] of bases) if (base) tree.bases.set(key, base);
  tree.routes = tree.routes.filter(({ router }) => !origins.has(router));
  tree.mounts = tree.mounts.filter(({ parent }) => !origins.has(parent));
}
