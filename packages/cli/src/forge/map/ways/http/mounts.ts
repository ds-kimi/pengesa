import { accessChecks } from '../../calls/auth.ts';
import type { App, Module } from '../../modules/load.ts';
import { chainsIn, firstIn } from '../../modules/within.ts';
import { placeOf } from '../../reach/follow.ts';
import type { Chain, Step } from '../../read/chains.ts';
import { argumentsOf, type Span } from '../../read/expression.ts';
import { joinPath } from '../way.ts';
import { keyIn } from './bases.ts';
import { childAt, isInline } from './child.ts';
import { prefixesOf } from './places/prefixes.ts';
import { mountedBy, takenBy } from './prefix.ts';
import { isParameter, parameterKey } from './router/parameters.ts';
import { routerKey } from './router/router.ts';

/** One router placed under another, or handed to a function that fills it. */
export interface Mount {
  parent: string;
  child: string;
  prefix: string;
  /** Where the parent takes it, to know which checks come before. */
  file: string;
  at: number;
  /** As in `Given`. */
  given?: number;
}

/** A check of the caller put on a router, for what is added after it. */
export interface Guard {
  router: string;
  file: string;
  at: number;
  names: string[];
  /** It only runs for the paths under this one. */
  prefix: string;
  /** It only runs for that path itself: `use('/admin', check)` of Hono, without a `*`. */
  isExact: boolean;
  /** As in `Given`. */
  given?: number;
}

// Take code that may answer a request on a path the map cannot name.
const ANSWERS = /^(use|param|addHook|setNotFoundHandler|setErrorHandler|notFound|onError)$/;

function fromStep(app: App, module: Module, router: string, step: Step, at: number): Placed {
  const args = takenBy(module, step);
  const { path: file } = module.source;
  const mounts: Mount[] = [];
  const names: string[] = [];
  const middleware: Span[] = [];
  const isRegister = step.name === 'register';
  // `route('/books', books)` and `mount()` take no middleware, and what a plugin
  // written in place checks is for its own routes.
  const checks =
    /^(use|addHook)$/.test(step.name) || (isRegister && args[0] && !isInline(module, args[0]));
  const prefixes = prefixesOf(app, module, step, args);
  for (const arg of isRegister ? args.slice(0, 1) : args) {
    const inner = isRegister ? undefined : mountedBy(app, module, arg);
    const child = childAt(app, module, inner?.router ?? arg);
    for (const { path } of prefixes) {
      const prefix = joinPath(path, inner?.prefix ?? '').replace(/^\/$/, '');
      if (child && child !== router) mounts.push({ parent: router, child, prefix, file, at });
    }
    if (ANSWERS.test(step.name)) middleware.push(arg);
    // `use('/auth', authRoutes)`: a router is no check, whatever its name.
    const isRouter = child !== undefined && !isParameter(child);
    for (const chain of checks && !isRouter ? chainsIn(module, arg) : [])
      names.push(...accessChecks(app, module, chain, true));
  }
  const guards = names.length
    ? prefixes.map(({ path: prefix, isExact }) => ({ router, file, at, names, prefix, isExact }))
    : [];
  return { mounts, middleware, guards };
}

export interface Placed {
  mounts: Mount[];
  guards: Guard[];
  /** The code given to `use()` and `addHook()`: it answers no route of its own that the map can name. */
  middleware: Span[];
}

/** What `chain` places on the router it starts from. */
export function placedBy(app: App, module: Module, chain: Chain): Placed {
  const found: Placed = { mounts: [], guards: [], middleware: [] };
  const takes = chain.steps.filter(
    ({ name, call }) =>
      call !== undefined && (ANSWERS.test(name) || /^(register|route|mount)$/.test(name)),
  );
  const router = takes.length ? keyIn(app, module, chain) : undefined;
  for (const step of router ? takes : []) {
    if (step.name === 'param') {
      // `param('id', load)` runs before every route with an `:id`, and takes no router.
      found.middleware.push(...takenBy(module, step).slice(1));
      continue;
    }
    const placed = fromStep(app, module, router as string, step, chain.at);
    found.mounts.push(...placed.mounts);
    found.guards.push(...placed.guards);
    found.middleware.push(...placed.middleware);
  }
  return found;
}

/** `addRoutes(app)`: a router handed to a function of the app, which adds to it. */
export function handedOver(app: App, module: Module, chain: Chain): Mount[] {
  const { toks } = module.source;
  const last = chain.steps.at(-1) ?? chain.root;
  // `require('./routes')(app)`: the call that hands it over is the second one.
  const isLoaded = last === chain.root && last.name === 'require' && toks[chain.to + 1]?.v === '(';
  const call = isLoaded ? chain.to + 1 : last.call;
  if (call === undefined || chain.made || toks[call]?.v !== '(') return [];
  const args = argumentsOf(module.source, call);
  // `app` or `this.router`, not a value made on the spot.
  const given = args.flatMap((arg) => {
    const named = firstIn(module, arg);
    const isName =
      named?.at === arg.from &&
      named.to >= arg.to &&
      [named.root, ...named.steps].every((step) => step.call === undefined);
    return isName ? [{ arg, named }] : [];
  });
  const place = given.length ? placeOf(app, module, chain) : undefined;
  if (!place || 'package' in place) return [];
  return given.flatMap(({ arg, named }) => {
    const parent = routerKey(app, module, named);
    const child = parent && parameterKey(place.module, place.span, args.indexOf(arg));
    return child && child !== parent
      ? [{ parent, child, prefix: '', file: module.source.path, at: chain.at }]
      : [];
  });
}
