import type { App } from '../../modules/load.ts';
import type { Node } from '../../reach/signature.ts';
import { joinPath, lineAt, nodeAt, type Way } from '../way.ts';
import { keyIn, readBase } from './bases.ts';
import { handedOver, placedBy } from './mounts.ts';
import { placesOf } from './places/places.ts';
import type { Placed, Tree } from './places/tree.ts';
import { placeCopies } from './router/given/copies.ts';
import { untold } from './router/unmounted.ts';
import { routesIn } from './routes/routes.ts';
import { addsUnread } from './routes/unread.ts';

const FRAMEWORKS =
  /^(express|express-promise-router|fastify|hono|@hono\/.+|koa|koa-router|@koa\/router|restify|polka|elysia|itty-router)$/;
/** Routers that take each other in turn have paths without end. */
const MAX_PLACES = 100;

/** Everything the app puts on its routers, file by file. */
function readTree(app: App): Tree {
  const tree: Tree = {
    ...{ routes: [], mounts: [], guards: [], bases: new Map(), middleware: [], unread: [] },
  };
  // Asked of the whole repository: a workspace may declare its framework at the
  // root, and a `package.json` with only a `type` may sit next to the code.
  if (!app.packages.some(({ uses }) => Object.keys(uses).some((name) => FRAMEWORKS.test(name))))
    return tree;
  for (const module of app.modules.values()) {
    if (module.directive === 'use client') continue;
    for (const chain of module.chains) {
      const { mounts, guards, middleware } = placedBy(app, module, chain);
      tree.mounts.push(...mounts, ...handedOver(app, module, chain));
      tree.guards.push(...guards);
      tree.middleware.push(...middleware.map((span) => nodeAt(module, 'middleware', span)));
      readBase(app, module, chain, tree);
      const own = routesIn(app, module, chain);
      const isUnread = !own.length && addsUnread(app, module, chain);
      const router = own.length || isUnread ? keyIn(app, module, chain) : undefined;
      if (!router) continue;
      const place = `${module.source.path}:${lineAt(module, chain.at)}`;
      if (isUnread) tree.unread.push({ router, place });
      for (const route of own) tree.routes.push({ ...route, from: module, router, at: chain.at });
    }
  }
  return tree;
}

export interface HttpWays {
  ways: Way[];
  middleware: Node[];
  /** Routes with more paths than are listed. */
  cut: Way[];
  /** Where routes are added that are not listed. */
  unread: string[];
  /** Where a router gets a route while nothing that was read mounts it. */
  unmounted: string[];
}

/** The paths of one route, each with the checks before it. */
function placedAt(tree: Tree, placed: Placed): { found: Way[]; cut: Way[] } {
  const { module, from, router, at, given = 0, methods, paths, line, code, checks } = placed;
  const { path: file } = from.source;
  const starts = [nodeAt(module, 'handler', code)];
  const found: Way[] = [];
  const cut: Way[] = [];
  for (const own of paths) {
    let left = MAX_PLACES;
    for (const place of placesOf(tree, router, { file, at, path: joinPath(own), given })) {
      const before = [...place.before, ...checks];
      const base = { kind: 'route' as const, path: place.path, file, line, starts, before };
      if (left-- === 0) {
        cut.push(base);
        break;
      }
      for (const method of methods.length ? methods : ['ANY'])
        found.push({ ...base, method: method.toUpperCase() });
    }
  }
  return { found, cut };
}

/**
 * One way in for each route and path. `use('/x', r)` and `use('/x', check, r)`
 * place a router twice, and a request takes the first: only what is checked in both counts.
 */
function eachOnce(ways: readonly Way[]): Way[] {
  const found = new Map<string, Way>();
  for (const way of ways) {
    const id = `${way.method} ${way.path} ${way.file}:${way.line}`;
    const other = found.get(id);
    const before = other ? way.before.filter((name) => other.before.includes(name)) : way.before;
    found.set(id, { ...way, before });
  }
  return [...found.values()];
}

/** The routes of Express, Fastify, Hono and Koa routers, with the prefixes they are mounted under. */
export function httpWays(app: App): HttpWays {
  const tree = readTree(app);
  placeCopies(app, tree);
  const placed = tree.routes.map((route) => placedAt(tree, route));
  return {
    ways: eachOnce(placed.flatMap(({ found }) => found)),
    middleware: tree.middleware,
    cut: placed.flatMap(({ cut }) => cut),
    ...untold(app, tree),
  };
}
