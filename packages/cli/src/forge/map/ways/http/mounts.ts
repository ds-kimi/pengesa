import { accessCheck } from '../../calls/auth.ts';
import { type App, chainsIn, type Module } from '../../modules/load.ts';
import { placeOf } from '../../reach/follow.ts';
import type { Chain, Step } from '../../read/chains.ts';
import { argumentsOf, type Span } from '../../read/expression.ts';
import { membersOf } from '../../read/members.ts';
import { childAt, isInline } from './child.ts';
import { parameterKey, routerKey } from './router/router.ts';
import { textsOf } from './routes/texts.ts';

/** One router placed under another, or handed to a function that fills it. */
export interface Mount {
  parent: string;
  child: string;
  prefix: string;
  /** Where the parent takes it, to know which checks come before. */
  file: string;
  at: number;
}

/** A check of the caller put on a router, for what is added after it. */
export interface Guard {
  router: string;
  file: string;
  at: number;
  names: string[];
  /** It only runs for the paths under this one. */
  prefix: string;
}

/** The prefix in the options of Fastify's `register(plugin, { prefix: '/x' })`. */
export function prefixIn(module: Module, options: Span | undefined): string {
  if (!options || module.source.toks[options.from]?.v !== '{') return '';
  const span = membersOf(module.source, options.from).get('prefix');
  return (span && textsOf(module, { from: span.from + 2, to: span.to })[0]) ?? '';
}

function fromStep(app: App, module: Module, router: string, step: Step, at: number): Placed {
  const args = argumentsOf(module.source, step.call as number);
  const { path: file } = module.source;
  const mounts: Mount[] = [];
  const names: string[] = [];
  const middleware: Span[] = [];
  const isRegister = step.name === 'register';
  // `route('/books', books)` and `mount()` take no middleware, and what a plugin
  // written in place checks is for its own routes.
  const checks =
    /^(use|addHook)$/.test(step.name) || (isRegister && args[0] && !isInline(module, args[0]));
  const [first] = args;
  // The first text of `addHook` names a moment, not a path.
  const text = first && step.name !== 'addHook' ? textsOf(module, first, false)[0] : undefined;
  const prefix = isRegister ? prefixIn(module, args[1]) : (text ?? '').replace(/\/?\*$/, '');
  for (const arg of isRegister ? args.slice(0, 1) : args) {
    const child = childAt(app, module, arg);
    if (child && child !== router) mounts.push({ parent: router, child, prefix, file, at });
    if (/^(use|addHook)$/.test(step.name)) middleware.push(arg);
    for (const chain of checks ? chainsIn(module, arg) : []) {
      const name = accessCheck(module.source, chain, true);
      if (name) names.push(name);
    }
  }
  return { mounts, middleware, guards: names.length ? [{ router, file, at, names, prefix }] : [] };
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
    ({ name, call }) => call !== undefined && /^(use|register|route|addHook|mount)$/.test(name),
  );
  const router = takes.length ? routerKey(app, module, chain) : undefined;
  for (const step of router ? takes : []) {
    const placed = fromStep(app, module, router as string, step, chain.at);
    found.mounts.push(...placed.mounts);
    found.guards.push(...placed.guards);
    found.middleware.push(...placed.middleware);
  }
  return found;
}

/** `addRoutes(app)`: a router handed to a function of the app, which adds to it. */
export function handedOver(app: App, module: Module, chain: Chain): Mount[] {
  const last = chain.steps.at(-1) ?? chain.root;
  if (last.call === undefined || chain.made || module.source.toks[last.call]?.v !== '(') return [];
  const args = argumentsOf(module.source, last.call);
  const plain = args.filter(({ from, to }) => from === to && module.source.toks[from]?.k === 'w');
  if (!plain.length) return [];
  const place = placeOf(app, module, chain);
  if (!place || 'package' in place) return [];
  return plain.flatMap((arg) => {
    const [named] = chainsIn(module, arg);
    const parent = named && routerKey(app, module, named);
    const child = parent && parameterKey(place.module, place.span, args.indexOf(arg));
    return child && child !== parent
      ? [{ parent, child, prefix: '', file: module.source.path, at: chain.at }]
      : [];
  });
}
