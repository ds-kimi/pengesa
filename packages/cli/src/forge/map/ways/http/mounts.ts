import { accessCheck } from '../../calls/auth.ts';
import { type App, chainsIn, type Module } from '../../modules/load.ts';
import { placeOf } from '../../reach/follow.ts';
import type { Chain, Step } from '../../read/chains.ts';
import { argumentsOf, type Span } from '../../read/expression.ts';
import { membersOf } from '../../read/members.ts';
import { parameterKey, routerKey } from './router.ts';
import { textsOf } from './routes.ts';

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

/** The router, or the plugin function taking one, that the argument `span` names. */
function childAt(app: App, module: Module, span: Span): string | undefined {
  const { source } = module;
  const chain = chainsIn(module, span)[0];
  const inline =
    source.toks[span.from]?.v === '(' || /^(async|function)$/.test(source.toks[span.from]?.v ?? '');
  if (inline) return parameterKey(module, span);
  if (!chain || chain.at > span.from + 1) return undefined;
  const key = routerKey(app, module, chain);
  if (key && chain.to >= span.to) return key;
  const place = placeOf(app, module, chain);
  if (!place || 'package' in place) return undefined;
  return parameterKey(place.module, place.span);
}

/** The prefix in the options of Fastify's `register(plugin, { prefix: '/x' })`. */
function prefixIn(module: Module, options: Span | undefined): string {
  if (!options || module.source.toks[options.from]?.v !== '{') return '';
  const span = membersOf(module.source, options.from).get('prefix');
  return (span && textsOf(module, { from: span.from + 2, to: span.to })[0]) ?? '';
}

function fromStep(app: App, module: Module, router: string, step: Step, at: number) {
  const args = argumentsOf(module.source, step.call as number);
  const { path: file } = module.source;
  const mounts: Mount[] = [];
  const names: string[] = [];
  const isRegister = step.name === 'register';
  const [first] = args;
  // The first text of `addHook` names a moment, not a path.
  const text = first && step.name !== 'addHook' ? textsOf(module, first, false)[0] : undefined;
  const prefix = isRegister ? prefixIn(module, args[1]) : (text ?? '').replace(/\/?\*$/, '');
  for (const arg of isRegister ? args.slice(0, 1) : args) {
    const child = childAt(app, module, arg);
    if (child && child !== router) mounts.push({ parent: router, child, prefix, file, at });
    for (const chain of chainsIn(module, arg)) {
      const name = accessCheck(module.source, chain, true);
      if (name) names.push(name);
    }
  }
  return { mounts, guards: names.length ? [{ router, file, at, names, prefix }] : [] };
}

/** What `chain` places on the router it starts from. */
export function placedBy(
  app: App,
  module: Module,
  chain: Chain,
): { mounts: Mount[]; guards: Guard[] } {
  const found = { mounts: [] as Mount[], guards: [] as Guard[] };
  const takes = chain.steps.filter(
    ({ name, call }) => call !== undefined && /^(use|register|route|addHook|mount)$/.test(name),
  );
  const router = takes.length ? routerKey(app, module, chain) : undefined;
  for (const step of router ? takes : []) {
    const placed = fromStep(app, module, router as string, step, chain.at);
    found.mounts.push(...placed.mounts);
    found.guards.push(...placed.guards);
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
