import type { App, Module } from '../../../modules/load.ts';
import { firstIn } from '../../../modules/within.ts';
import { type Place, placeOf } from '../../../reach/follow.ts';
import { startOf } from '../../../reach/inside/field.ts';
import type { Chain } from '../../../read/chains.ts';
import type { Span } from '../../../read/expression.ts';
import { choicesOf, givenBack } from './given/choices.ts';
import { copiesIn, isFresh } from './given/fresh.ts';
import { isBased, routerKey } from './router.ts';

/** Packages whose objects take routes. */
const ROUTERS =
  /^(express|express-promise-router|fastify|hono|hono\/(tiny|quick|base|factory)|@hono\/zod-openapi|koa|koa-router|@koa\/router|router|restify|polka|elysia|itty-router|find-my-way)$/;
const MAX_DEPTH = 6;

/** The router that the value at `span` makes, takes from a function, or is another name of. */
function madeBy(app: App, module: Module, span: Span, depth: number): string | undefined {
  if (depth > MAX_DEPTH) return undefined;
  for (const from of choicesOf(module.source, span.from)) {
    const start = startOf(module, { from, to: from });
    const chain = firstIn(module, { from: start, to: start });
    if (!chain) continue;
    if (isBased(chain)) return `${module.source.path}:${start}`;
    const key = routerKey(app, module, chain, depth + 1) ?? givenAt(app, module, chain, depth + 1);
    if (key) return key;
  }
  return undefined;
}

/** The router that the function `chain` calls gives, or this call's own when it makes one each time. */
export function givenAt(app: App, module: Module, chain: Chain, depth: number): string | undefined {
  const place = placeOf(app, module, chain);
  const key = returned(app, place, depth);
  if (!key || !place || 'package' in place || !gives.get(place.span)?.fresh) return key;
  const copy = `${module.source.path}:${chain.at}`;
  copiesIn(app).set(copy, key);
  return copy;
}

/** As in `handle.ts`: nothing found from far away is no answer for who asks from nearer. */
const gives = new WeakMap<Span, { key?: string; fresh?: boolean; depth: number }>();

/** The router a function of the app gives back: `const make = () => { … return router; }`. */
export function returned(app: App, place: Place | undefined, depth = 0): string | undefined {
  if (!place || 'package' in place || depth > MAX_DEPTH) return undefined;
  const { module, span } = place;
  const known = gives.get(span);
  if (known && (known.key || known.depth <= depth)) return known.key;
  // A function that returns itself, many times over, is asked once.
  gives.set(span, { depth });
  for (const from of givenBack(module.source, span)) {
    const key = madeBy(app, module, { from, to: from }, depth + 1);
    if (!key) continue;
    gives.set(span, { depth, key, fresh: isFresh(module, span, from, key) });
    return key;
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
  const { module, decl, value, span } = place;
  if (decl.base !== undefined && span === decl) {
    // `class Api extends Hono`: every one of them has the routes the class adds.
    const base = firstIn(module, { from: decl.base, to: decl.base });
    const above = base && placeOf(app, module, base);
    return above && 'package' in above && ROUTERS.test(above.package)
      ? `${module.source.path}:${decl.from}`
      : undefined;
  }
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
