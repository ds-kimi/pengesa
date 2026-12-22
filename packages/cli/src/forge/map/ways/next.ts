import type { App, Module } from '../modules/load.ts';
import { placeOf } from '../reach/follow.ts';
import { exported } from '../reach/resolve.ts';
import type { Node } from '../reach/signature.ts';
import { joinPath, lineAt, nodeAt, type Way } from './way.ts';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
const ROUTE = /^(?:src\/)?app\/(?:(.*)\/)?route\.[jt]sx?$/;
const PAGE = /^(?:src\/)?app\/(?:(.*)\/)?page\.[jt]sx?$/;
const OLD = /^(?:src\/)?pages\/(.*?)(?:\/?index)?\.[jt]sx?$/;

/** `(shop)/[id]/@modal/[...rest]` as the address it answers: `/:id/*`. */
function address(folders: string): string {
  const parts = folders.split('/').filter((part) => !/^(?:\(.*\)|@.*)$/.test(part));
  const named = parts.map((part) =>
    part
      .replace(/^\(\.{1,3}\)/, '')
      .replace(/^\[{1,2}\.\.\..+\]{1,2}$/, '*')
      .replace(/^\[(.+)\]$/, ':$1'),
  );
  return joinPath(...named);
}

interface Entry {
  node: Node;
  answeredBy?: string;
}

/** What the file exports as `name`: code written in the app, or a handler a package gives. */
function entryOf(app: App, module: Module, name: string): Entry | undefined {
  const target = module.exports.has(name) ? exported(app, module, name) : undefined;
  if (!target) return undefined;
  if ('package' in target) {
    // Handed over by a package: there is no code of the app to read.
    return { node: nodeAt(module, name, { from: 0, to: -1 }), answeredBy: target.package };
  }
  if (!target.decl) return undefined;
  const node = nodeAt(target.module, name, target.decl);
  // `export const GET = REST_GET(config)`.
  const maker = target.module.chains.find(({ at }) => at === target.decl?.init);
  const place = maker && placeOf(app, target.module, { ...maker, steps: [] });
  return place && 'package' in place ? { node, answeredBy: place.package } : { node };
}

function way(
  module: Module,
  kind: Way['kind'],
  method: string,
  path: string,
  entries: Entry[],
): Way {
  const [first] = entries;
  const own = first?.node.module === module && first.node.to >= 0;
  const line = own ? lineAt(module, first.node.from) : 1;
  const starts = entries.map(({ node }) => node);
  const { answeredBy } = first ?? {};
  const { path: file } = module.source;
  return { kind, method, path, file, line, starts, before: [], ...(answeredBy && { answeredBy }) };
}

/** The ways into a Next.js app that its file names give: route handlers, API routes and pages. */
export function nextWays(app: App, module: Module): Way[] {
  if (!module.package?.uses.next) return [];
  const { dir } = module.package;
  const path = dir ? module.source.path.slice(dir.length + 1) : module.source.path;
  const get = (name: string) => entryOf(app, module, name);
  const route = ROUTE.exec(path);
  if (route) {
    return METHODS.flatMap((method) => {
      const entry = get(method);
      return entry ? [way(module, 'route', method, address(route[1] ?? ''), [entry])] : [];
    });
  }
  const page = PAGE.exec(path);
  const old = OLD.exec(path);
  const names = page ? ['default', 'generateMetadata'] : ['getServerSideProps', 'getInitialProps'];
  const isApi = old?.[1]?.startsWith('api');
  const starts = (isApi ? ['default'] : names).map(get).filter((entry) => entry !== undefined);
  if (!starts.length || !(page ?? old)) return [];
  if (isApi) return [way(module, 'route', 'ANY', address(old?.[1] ?? ''), starts)];
  if (page && module.directive === 'use client') return [];
  return [way(module, 'page', 'GET', address((page ?? old)?.[1] ?? ''), starts)];
}
