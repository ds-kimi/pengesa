import type { App, Module } from '../../modules/load.ts';
import { placeOf, placeOfTarget } from '../../reach/follow.ts';
import { exported } from '../../reach/resolve.ts';
import type { Node } from '../../reach/signature.ts';
import { lineAt, nodeAt, type Way } from '../way.ts';
import { answers } from './address.ts';
import { inCommonJs } from './commonjs.ts';
import { insideNext } from './root.ts';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

interface Entry {
  node: Node;
  answeredBy?: string;
}

/** What the file exports as `name`: code written in the app, or a handler a package gives. */
function entryOf(app: App, module: Module, name: string): Entry | undefined {
  const target = exported(app, module, name);
  if (!target) {
    const node = inCommonJs(app, module, name);
    return node && { node };
  }
  if ('package' in target) {
    // Handed over by a package: there is no code of the app to read.
    return { node: nodeAt(module, name, { from: 0, to: -1 }), answeredBy: target.package };
  }
  if (!target.decl) return undefined;
  // `const { GET } = handlers`, `const PUT = GET`: the code is behind the name.
  const code = placeOfTarget(app, target);
  const node =
    code && !('package' in code)
      ? nodeAt(code.module, name, code.span)
      : nodeAt(target.module, name, target.decl);
  // `export const GET = REST_GET(config)`.
  const maker = target.module.chains.find(({ at }) => at === target.decl?.init);
  const place = maker && placeOf(app, target.module, { ...maker, steps: [] });
  return place && 'package' in place ? { node, answeredBy: place.package } : { node };
}

/** `Page.getInitialProps = …` and `static getInitialProps()`, which no export names. */
function initialProps(module: Module): Entry[] {
  const { toks, parent } = module.source;
  const at = toks.findIndex(
    ({ v }, i) => v === 'getInitialProps' && /^[=(]$/.test(toks[i + 1]?.v ?? ''),
  );
  if (at < 0) return [];
  const open = parent[at] as number;
  // The rest of the block it is in: more than its own code, and never less.
  return [
    {
      node: nodeAt(module, 'getInitialProps', {
        from: at,
        to: open < 0 ? toks.length - 1 : (module.source.match[open] as number),
      }),
    },
  ];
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
  const path = insideNext(app, module);
  const file = path === undefined ? undefined : answers(path);
  if (!file) return [];
  const get = (name: string) => entryOf(app, module, name);
  if (file.kind === 'route')
    return METHODS.flatMap((method) => {
      const entry = get(method);
      return entry ? [way(module, 'route', method, file.path, [entry])] : [];
    });
  const starts = file.names.map(get).filter((entry) => entry !== undefined);
  if (file.kind === 'old page') starts.push(...initialProps(module));
  if (!starts.length || (file.kind === 'page' && module.directive === 'use client')) return [];
  return file.kind === 'api'
    ? [way(module, 'route', 'ANY', file.path, starts)]
    : [way(module, 'page', 'GET', file.path, starts)];
}
