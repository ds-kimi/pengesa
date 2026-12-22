import type { App, Module } from '../../modules/load.ts';
import { joinPath, nodeAt, type Way } from '../way.ts';
import { type Guard, handedOver, type Mount, placedBy } from './mounts.ts';
import { routerKey } from './router.ts';
import { type OwnRoute, routesIn, textsOf } from './routes.ts';

interface Placed extends OwnRoute {
  module: Module;
  router: string;
  at: number;
}

interface Tree {
  routes: Placed[];
  mounts: Mount[];
  guards: Guard[];
  /** Hono's `basePath('/api')`, by router. */
  bases: Map<string, string>;
}

const FRAMEWORKS =
  /^(express|express-promise-router|fastify|hono|@hono\/.+|koa|koa-router|@koa\/router|restify|polka|elysia|itty-router)$/;
const MAX_DEPTH = 8;
const MAX_PLACES = 10;

/** Everything the app puts on its routers, file by file. */
function readTree(app: App): Tree {
  const tree: Tree = { routes: [], mounts: [], guards: [], bases: new Map() };
  for (const module of app.modules.values()) {
    if (!Object.keys(module.package?.uses ?? {}).some((name) => FRAMEWORKS.test(name))) continue;
    if (module.directive === 'use client') continue;
    for (const chain of module.chains) {
      const { mounts, guards } = placedBy(app, module, chain);
      tree.mounts.push(...mounts, ...handedOver(app, module, chain));
      tree.guards.push(...guards);
      const base = chain.steps.find(({ name }) => name === 'basePath');
      const text =
        base && textsOf(module, { from: (base.call ?? 0) + 1, to: (base.call ?? 0) + 1 })[0];
      const based = text && routerKey(app, module, chain);
      if (based) tree.bases.set(based, text);
      const own = routesIn(module, chain);
      const router = own.length ? routerKey(app, module, chain) : undefined;
      if (router)
        for (const route of own) tree.routes.push({ ...route, module, router, at: chain.at });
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
function placesOf(
  tree: Tree,
  router: string,
  spot: Spot,
  depth = 0,
): Array<{ path: string; before: string[] }> {
  const own = checksOn(tree, router, spot);
  const path = joinPath(tree.bases.get(router) ?? '', spot.path);
  const parents = depth > MAX_DEPTH ? [] : tree.mounts.filter(({ child }) => child === router);
  if (!parents.length) return [{ path, before: own }];
  return parents
    .flatMap(({ parent, prefix, file, at }) =>
      // One further: a check given in the same call as the router runs before it.
      placesOf(tree, parent, { file, at: at + 1, path: joinPath(prefix, path) }, depth + 1),
    )
    .map((place) => ({ path: place.path, before: [...place.before, ...own] }))
    .slice(0, MAX_PLACES);
}

/** The routes of Express, Fastify, Hono and Koa routers, with the prefixes they are mounted under. */
export function httpWays(app: App): Way[] {
  const tree = readTree(app);
  const found: Way[] = [];
  for (const { module, router, at, methods, paths, line, code } of tree.routes) {
    const { path: file } = module.source;
    const starts = [nodeAt(module, 'handler', code)];
    for (const own of paths) {
      for (const { path, before } of placesOf(tree, router, { file, at, path: joinPath(own) })) {
        const base = { kind: 'route' as const, path, file, line, starts, before };
        for (const method of methods.length ? methods : ['ANY'])
          found.push({ ...base, method: method.toUpperCase() });
      }
    }
  }
  return found;
}
