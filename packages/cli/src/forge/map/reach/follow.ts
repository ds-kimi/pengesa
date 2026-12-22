import { type App, chainsIn, type Module } from '../modules/load.ts';
import type { Chain } from '../read/chains.ts';
import type { Decl } from '../read/declare.ts';
import type { Span } from '../read/expression.ts';
import { aroundThis } from './around.ts';
import { exported, imported, named, type Target } from './resolve.ts';

/** Where a chain leads: a piece of the app's code, or a name in a package. */
export type Place =
  | { module: Module; decl: Decl; span: Span; rest: string[] }
  | { package: string; name: string; rest: string[] };

const MAX_HOPS = 10;

/** The module named by `require('x')` or `import('x')`. */
function required(app: App, module: Module, { root }: Chain): Target | undefined {
  if ((root.name !== 'require' && root.name !== 'import') || root.call === undefined)
    return undefined;
  const spec = module.source.toks[root.call + 1];
  return spec?.k === 's' ? imported(app, module, { spec: spec.v, name: 'default' }) : undefined;
}

/**
 * The code or package that `chain`, read in `module`, refers to. `further`
 * is what the caller goes on to read from it.
 */
export function placeOf(
  app: App,
  module: Module,
  chain: Chain,
  further: readonly string[] = [],
  hops = 0,
): Place | undefined {
  const { root, steps, at } = chain;
  const target =
    required(app, module, chain) ??
    (root.name === 'this' ? aroundThis(module, at) : named(app, module, root.name, at));
  const path = [...steps.map(({ name }) => name), ...further];
  return target && descend(app, target, path, hops);
}

/**
 * Where the value at `span` leads when it is only another name, a
 * `require()` or a `new Name()`: `const db = pool`, `{ client }`.
 */
function behind(app: App, module: Module, span: Span, path: string[], hops: number) {
  const { toks } = module.source;
  let start = span.from;
  while (toks[start]?.v === 'await' || toks[start]?.v === 'new') start++;
  const [first] = chainsIn(module, { from: start, to: start });
  if (!first) return undefined;
  const whole = first.to >= span.to;
  const last = first.steps.at(-1) ?? first.root;
  const isRequire = /^(?:require|import)$/.test(first.root.name) && !first.steps.length;
  // `new Name().start()` is what `start` returns, not a `Name`.
  const isMade = first.made && !first.steps.length;
  if (!whole || (last.call !== undefined && !isMade && !isRequire)) return undefined;
  return placeOf(app, module, first, path, hops + 1);
}

/** The value of a member written `name: value` or `name = value`; the name itself in `{ name }`. */
function writtenAt({ source }: Module, { from, to }: Span): Span {
  const mark = source.toks[from + 1]?.v;
  return to > from + 1 && (mark === ':' || mark === '=') ? { from: from + 2, to } : { from, to };
}

/** Goes down `path` from `target`: into a module's exports, an object's members, a class's methods. */
function descend(app: App, target: Target, path: string[], hops: number): Place | undefined {
  if (hops > MAX_HOPS) return undefined;
  if ('package' in target) return { ...target, rest: path };
  const { module, decl } = target;
  const [next = '', ...rest] = path;
  if (!decl) {
    const found = next === '' ? undefined : exported(app, module, next, hops);
    if (found) return descend(app, found, rest, hops + 1);
    const main = exported(app, module, 'default', hops);
    return main && !('package' in main) && main.decl
      ? descend(app, main, path, hops + 1)
      : undefined;
  }
  const member = decl.member === undefined ? decl.members.get(next) : undefined;
  if (member) {
    const value = writtenAt(module, member);
    return behind(app, module, value, rest, hops) ?? { module, decl, span: member, rest };
  }
  const whole = { module, decl, span: decl, rest: path };
  if (decl.init === undefined) return whole;
  const further = decl.member === undefined ? path : [decl.member, ...path];
  return behind(app, module, decl, further, hops) ?? whole;
}
