import type { App, Module } from '../modules/load.ts';
import { firstIn } from '../modules/within.ts';
import type { Chain } from '../read/chains.ts';
import type { Decl } from '../read/declare.ts';
import type { Span } from '../read/expression.ts';
import { aroundThis } from './inside/around.ts';
import { fieldValues, startOf, writtenAt } from './inside/field.ts';
import { exported, named, required, type Target } from './resolve.ts';

/**
 * Where a chain leads: a piece of the app's code, with the `value` of a
 * member that is one; or a name in a package, with the place its object is
 * `made`, which tells two `new Router()` apart.
 */
export type Place =
  | { module: Module; decl: Decl; span: Span; rest: string[]; value?: Span }
  | { package: string; name: string; rest: string[]; made?: string };

const MAX_HOPS = 10;

/** Every part of the map asks where the same chain leads, and a chain leads to one place. */
const places = new WeakMap<Chain, { place: Place | undefined }>();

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
  const isWhole = !further.length && !hops;
  const known = isWhole ? places.get(chain) : undefined;
  if (known) return known.place;
  const target =
    required(app, module, chain) ??
    (/^(this|super)$/.test(root.name)
      ? aroundThis(module, at, root.name === 'super')
      : named(app, module, root.name, at));
  const path = [...steps.map(({ name }) => name), ...further];
  const place = target && descend(app, target, path, hops);
  if (isWhole) places.set(chain, { place });
  return place;
}

/**
 * Where the value at `span` leads when it is only another name, a
 * `require()` or a `new Name()`: `const db = pool`, `{ client }`.
 */
function behind(app: App, module: Module, span: Span, path: string[], hops: number) {
  const start = startOf(module, span);
  const first = firstIn(module, { from: start, to: start });
  if (!first) return undefined;
  const whole = first.to >= span.to;
  const last = first.steps.at(-1) ?? first.root;
  const isRequire = /^(?:require|import)$/.test(first.root.name) && !first.steps.length;
  // `new Name().start()` is what `start` returns, not a `Name`.
  const called = [first.root, ...first.steps].filter(({ call }) => call !== undefined);
  const isMade = first.made && called.length === 1 && called[0] === last;
  if (!whole || (last.call !== undefined && !isMade && !isRequire)) return undefined;
  const place = placeOf(app, module, first, path, hops + 1);
  return isMade && place && 'package' in place && !place.made
    ? { ...place, made: `${module.source.path}:${start}` }
    : place;
}

/** Goes down to the member `next` of `decl`, or of the class it extends. */
function inside(
  app: App,
  { module, decl }: { module: Module; decl: Decl },
  [next = '', ...rest]: string[],
  hops: number,
): Place | undefined {
  const own = decl.members.get(next);
  const fields = fieldValues(module, decl, next);
  const values = own ? [...fields, writtenAt(module, decl, own)] : fields;
  for (const span of values) {
    const found = behind(app, module, span, rest, hops);
    if (!found) continue;
    // `app: Application` says what it is, `this.app = express()` where it is made.
    const made = `${module.source.path}:${startOf(module, values[0] as Span)}`;
    return 'package' in found && !found.made && values.length > 1 ? { ...found, made } : found;
  }
  const [value] = values;
  if (value) return { module, decl, span: own ?? value, rest, value };
  const { base: at } = decl;
  const base = at === undefined ? undefined : firstIn(module, { from: at, to: at });
  return base && next ? placeOf(app, module, base, [next, ...rest], hops + 1) : undefined;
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
  const member = decl.member === undefined ? inside(app, { module, decl }, path, hops) : undefined;
  if (member) return member;
  const whole = { module, decl, span: decl, rest: path };
  if (decl.init === undefined) return whole;
  const further = decl.member === undefined ? path : [decl.member, ...path];
  return behind(app, module, decl, further, hops) ?? whole;
}

/** What `target`, or the member at `path` in it, stands for once every name on the way is followed. */
export function placeOfTarget(app: App, target: Target, path: string[] = []): Place | undefined {
  return descend(app, target, path, 0);
}
