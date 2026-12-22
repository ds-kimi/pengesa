import type { App, Module } from '../../modules/load.ts';
import { type Place, placeOf } from '../../reach/follow.ts';
import type { Chain } from '../../read/chains.ts';
import { argumentsOf, parametersIn, type Span } from '../../read/expression.ts';

/** Packages whose objects take routes. */
const ROUTERS =
  /^(express|express-promise-router|fastify|hono|hono\/(tiny|quick|base)|@hono\/zod-openapi|koa-router|@koa\/router|router|restify|polka|elysia|itty-router|find-my-way)$/;

/** The parameter `name` is in the list `params`: its place in it, or -1. */
function indexIn({ source }: Module, params: Span, name: string): number {
  if (params.from === params.to) return source.toks[params.from]?.v === name ? 0 : -1;
  return argumentsOf(source, params.from).findIndex(({ from }) => source.toks[from]?.v === name);
}

/** What identifies the router a function is given as its parameter number `index`. */
export function parameterKey(module: Module, span: Span, index = 0): string | undefined {
  const params = parametersIn(module.source, span);
  return params && `${module.source.path}:p${params.from}:${index}`;
}

/** The function around `at` that has a parameter `name`, as the key of that parameter. */
function asParameter(module: Module, name: string, at: number): string | undefined {
  const { toks, match, parent, path } = module.source;
  for (let open = parent[at] as number; open >= 0; open = parent[open] as number) {
    if (toks[open]?.v !== '{') continue;
    let i = toks[open - 1]?.v === '=>' ? open - 2 : open - 1;
    // Past a return type: `(app: App): Promise<void> {`.
    for (let left = 30; left > 0 && i > 0 && toks[i]?.v !== ')' && toks[i + 1]?.v !== '=>'; left--)
      i--;
    const from = toks[i]?.v === ')' ? (match[i] as number) : i;
    if (from < 0) continue;
    const params = { from, to: i };
    const index = indexIn(module, params, name);
    if (index >= 0) return `${path}:p${from}:${index}`;
  }
  return undefined;
}

/** The key of the value a place holds, when a router package made it. */
function keyOfPlace(app: App, place: Place | undefined): string | undefined {
  if (!place || 'package' in place || place.decl.init === undefined) return undefined;
  const { module, decl } = place;
  const init = decl.init as number;
  const start = module.source.toks[init]?.v === 'new' ? init + 1 : init;
  const made = module.chains.find(({ at }) => at === start);
  const origin = made && placeOf(app, module, { ...made, steps: [] });
  const isRouter = origin && 'package' in origin && ROUTERS.test(origin.package);
  const direct =
    made?.root.name === 'require' &&
    /^(express|fastify)$/.test(module.source.toks[start + 2]?.v ?? '');
  return isRouter || direct ? `${module.source.path}:${decl.from}` : undefined;
}

/** What identifies the router `chain` starts from; undefined when it is not one. */
export function routerKey(app: App, module: Module, chain: Chain): string | undefined {
  const root = { ...chain, steps: [] };
  const place = placeOf(app, module, root);
  if (!place) return asParameter(module, chain.root.name, chain.at);
  if (!('package' in place)) return keyOfPlace(app, place);
  if (!ROUTERS.test(place.package)) return undefined;
  // `const app = new Hono().get(…)`: the routes belong to `app`.
  const start = chain.made ? chain.at - 1 : chain.at;
  return `${module.source.path}:${start}`;
}
