import { namesOf, type Spot } from './blind.ts';
import type { App } from './modules/load.ts';
import { lostImports } from './modules/lost.ts';
import { plural } from './output/words.ts';
import { reachOf } from './reach/reach.ts';
import type { Known, Node } from './reach/signature.ts';
import type { MapWay } from './types.ts';
import type { HttpWays } from './ways/http/http.ts';
import { answers } from './ways/next/address.ts';
import { nextWays } from './ways/next/next.ts';
import { insideNext } from './ways/next/root.ts';
import { serversIn } from './ways/servers/servers.ts';
import { unnamedTools } from './ways/tools/tools.ts';
import { lineAt } from './ways/way.ts';

/** `line` with the places it is about; nothing when there are none. */
function spotAt(line: string, places: readonly string[]): Spot[] {
  if (!places.length) return [];
  return [{ line: `${line}: ${namesOf([...new Set(places)])}.`, unnamed: `${line}.` }];
}

/** Middleware that does more than pass a request on. It may answer one, on a path the map cannot name. */
function middlewareOf(app: App, middleware: readonly Node[], known: Known): Spot[] {
  const found = middleware
    .filter((node) => reachOf(app, [node], known).calls.length)
    .map((node) => `${node.module.source.path}:${lineAt(node.module, node.from)}`);
  return spotAt(
    'Middleware is not listed as a way in, and some of it may reach a dangerous call',
    found,
  );
}

/**
 * `routes/public/x.ts`: a folder that is mostly no code, in one that is loaded
 * by the names of its files. Tests are left out of it without a word.
 */
const ROUTES_ASIDE =
  /(?:^|\/)(?:routes|routers|controllers|handlers)\/(?:.*\/)?(?:public|static|examples?|vendor|build|out)\/(?!.*\.(?:test|spec)\.)/;

/** Files that Next.js answers a route with, and in which no handler was found. */
function unreadRoutes(app: App): string[] {
  return [...app.modules.values()].flatMap((module) => {
    const path = insideNext(app, module);
    const kind = path === undefined ? undefined : answers(path)?.kind;
    const isRoute = kind === 'route' || kind === 'api';
    return isRoute && !nextWays(app, module).length ? [module.source.path] : [];
  });
}

/** What answers requests and is not among the ways in. */
export function unlisted(app: App, http: HttpWays, known: Known): Spot[] {
  const { middleware, cut, unread, unmounted } = http;
  return [
    ...spotAt('Routes added with a method, a path or an object that is not written there', unread),
    ...spotAt('Routers that nothing seen here mounts, so their paths may lack a prefix', unmounted),
    ...spotAt('Imports that lead to no file, so what is behind them is not read', lostImports(app)),
    ...spotAt(
      'A Next.js config with basePath, rewrites or i18n: the addresses it adds are not listed',
      app.moreAddresses,
    ),
    ...spotAt(
      'Routers mounted in very many places, or in each other: not every path is listed',
      cut.map(({ file, line }) => `${file}:${line}`),
    ),
    ...middlewareOf(app, middleware, known),
    ...spotAt(
      'Tools for a model with no name written there, or all in one handler, are not listed',
      unnamedTools(app),
    ),
    ...spotAt('What a server without a framework answers is not read', serversIn(app)),
    ...spotAt('Routes of Next.js in which no handler was found', unreadRoutes(app)),
    ...spotAt(
      'Left out for the name of its folder, as nothing imports it',
      [...app.aside].filter((path) => ROUTES_ASIDE.test(path)),
    ),
  ];
}

/** The routes a package answers. */
export function handedOver(ways: readonly MapWay[]): Spot[] {
  const handed = new Map<string, number>();
  for (const { answeredBy } of ways)
    if (answeredBy) handed.set(answeredBy, (handed.get(answeredBy) ?? 0) + 1);
  return [...handed].map(([name, count]) => {
    const start = `${plural(count, 'way')} in answered by`;
    return {
      line: `${start} ${name}, whose code is not read.`,
      unnamed: `${start} a package, whose code is not read.`,
    };
  });
}
