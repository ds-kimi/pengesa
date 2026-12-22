import { type App, chainsIn, type Module } from '../../../modules/load.ts';
import { type Place, placeOf } from '../../../reach/follow.ts';
import { startOf } from '../../../reach/inside/field.ts';
import type { Chain } from '../../../read/chains.ts';
import type { Span } from '../../../read/expression.ts';
import { routerKey } from './router.ts';

/** Packages whose objects take routes. */
const ROUTERS =
  /^(express|express-promise-router|fastify|hono|hono\/(tiny|quick|base|factory)|@hono\/zod-openapi|koa|koa-router|@koa\/router|router|restify|polka|elysia|itty-router|find-my-way)$/;
const MAX_DEPTH = 6;

/** `app.basePath('/api')` is another router than `app`. */
export const isBased = ({ steps }: Chain): boolean => steps.some(({ name }) => name === 'basePath');

/** The router that the value at `span` makes, takes from a function, or is another name of. */
function madeBy(app: App, module: Module, span: Span, depth: number): string | undefined {
  const start = startOf(module, span);
  const [chain] = chainsIn(module, { from: start, to: start });
  if (!chain || depth > MAX_DEPTH) return undefined;
  if (isBased(chain)) return `${module.source.path}:${start}`;
  const own = routerKey(app, module, chain, depth + 1);
  return own ?? returned(app, placeOf(app, module, chain), depth + 1);
}

/** The router a function of the app gives back: `const make = () => { … return router; }`. */
export function returned(app: App, place: Place | undefined, depth = 0): string | undefined {
  if (!place || 'package' in place || depth > MAX_DEPTH) return undefined;
  const { module, span } = place;
  const { toks } = module.source;
  for (let i = span.from; i < span.to; i++) {
    if (toks[i]?.v !== 'return') continue;
    const key = madeBy(app, module, { from: i + 1, to: i + 1 }, depth + 1);
    if (key) return key;
  }
  return undefined;
}

/** The router that `place` holds. `at` is the token that led there. */
export function madeAt(
  app: App,
  from: Module,
  place: Place,
  at: number,
  depth: number,
): string | undefined {
  if ('package' in place)
    return ROUTERS.test(place.package) ? (place.made ?? `${from.source.path}:${at}`) : undefined;
  const { module, decl, value } = place;
  const init = value ?? (decl.init === undefined ? undefined : decl);
  return init && madeBy(app, module, init, depth);
}

const assigned = new WeakMap<Module, Map<string, number>>();

/** The router of `let app; … app = express()`. */
export function assignedTo(
  app: App,
  module: Module,
  name: string,
  depth: number,
): string | undefined {
  let starts = assigned.get(module);
  if (!starts) {
    starts = new Map();
    assigned.set(module, starts);
    const { toks } = module.source;
    for (const { root, steps, to } of module.chains) {
      const isSet = !steps.length && toks[to + 1]?.v === '=' && toks[to + 2]?.v !== '=';
      if (isSet && !starts.has(root.name)) starts.set(root.name, to + 2);
    }
  }
  const from = starts.get(name);
  return from === undefined ? undefined : madeBy(app, module, { from, to: from }, depth);
}
