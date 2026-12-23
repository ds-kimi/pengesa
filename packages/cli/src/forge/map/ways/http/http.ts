import type { App, Module } from '../../modules/load.ts';
import type { Node } from '../../reach/signature.ts';
import { joinPath, lineAt, nodeAt, type Way } from '../way.ts';
import { keyIn, readBase } from './bases.ts';
import { type Guard, handedOver, type Mount, placedBy } from './mounts.ts';
import { untold } from './router/unmounted.ts';
import { type OwnRoute, routesIn } from './routes/routes.ts';
import { addsUnread } from './routes/unread.ts';

interface Placed extends OwnRoute {
  /** The file that adds it, which may not hold its code. */
  from: Module;
  router: string;
  at: number;
}

interface Tree {
  routes: Placed[];
  mounts: Mount[];
  guards: Guard[];
  /** Hono's `basePath('/api')` and Koa's `prefix`, by router. */
  bases: Map<string, string>;
  middleware: Node[];
  /** Where a route is added that no text spells out. */
  unread: Array<{ router: string; place: string }>;
}

const FRAMEWORKS =
  /^(express|express-promise-router|fastify|hono|@hono\/.+|koa|koa-router|@koa\/router|restify|polka|elysia|itty-router)$/;
const MAX_DEPTH = 8;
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

/** Where a route stands: the file and token of the code that adds it, and its path so far. */
interface Spot {
  file: string;
  at: number;
  path: string;
}

/** The checks put on `router` before the code at `spot`, for the path it answers. */
function checksOn({ guards }: Tree, router: string, { file, at, path }: Spot): string[] {
  const before = guards.filter(
    (guard) =>
      guard.router === router &&
      // Nothing says in which order two files run: a check from another file is taken as before.
      (guard.file !== file || guard.at < at) &&
      (!guard.prefix || `${path}/`.startsWith(`${joinPath(guard.prefix)}/`.replace('//', '/'))),
  );
  return before.flatMap(({ names }) => names);
}

/** The full paths of a route, one for each place its router is mounted, with the checks on the way. */
function* placesOf(
  tree: Tree,
  router: string,
  spot: Spot,
  depth = 0,
): Generator<{ path: string; before: string[] }> {
  const own = checksOn(tree, router, spot);
  const path = joinPath(tree.bases.get(router) ?? '', spot.path);
  const parents = depth > MAX_DEPTH ? [] : tree.mounts.filter(({ child }) => child === router);
  if (!parents.length) yield { path, before: own };
  for (const { parent, prefix, file, at } of parents) {
    // One further: a check given in the same call as the router runs before it.
    const above = { file, at: at + 1, path: joinPath(prefix, path) };
    for (const place of placesOf(tree, parent, above, depth + 1))
      yield { path: place.path, before: [...place.before, ...own] };
  }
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

/** The routes of Express, Fastify, Hono and Koa routers, with the prefixes they are mounted under. */
export function httpWays(app: App): HttpWays {
  const tree = readTree(app);
  const found: Way[] = [];
  const cut: Way[] = [];
  for (const { module, from, router, at, methods, paths, line, code, checks } of tree.routes) {
    const { path: file } = from.source;
    const starts = [nodeAt(module, 'handler', code)];
    for (const own of paths) {
      let left = MAX_PLACES;
      for (const { path, before: above } of placesOf(tree, router, {
        file,
        at,
        path: joinPath(own),
      })) {
        const before = [...above, ...checks];
        const base = { kind: 'route' as const, path, file, line, starts, before };
        if (left-- === 0) {
          cut.push(base);
          break;
        }
        for (const method of methods.length ? methods : ['ANY'])
          found.push({ ...base, method: method.toUpperCase() });
      }
    }
  }
  // `use('/x', r.routes(), r.allowedMethods())` places one router twice.
  const idOf = ({ method, path, file, line }: Way) => `${method} ${path} ${file}:${line}`;
  const ways = [...new Map(found.map((way) => [idOf(way), way])).values()];
  return { ways, middleware: tree.middleware, cut, ...untold(app, tree) };
}
