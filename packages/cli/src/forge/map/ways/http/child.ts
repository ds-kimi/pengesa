import type { App, Module } from '../../modules/load.ts';
import { firstIn } from '../../modules/within.ts';
import { placeOf } from '../../reach/follow.ts';
import { startOf } from '../../reach/inside/field.ts';
import { argumentsOf, type Span } from '../../read/expression.ts';
import { returned } from './router/made.ts';
import { parameterKey } from './router/parameters.ts';
import { routerKey } from './router/router.ts';

/** True for a function written in place, or in a wrapper: `async (scope) => {}`, `fp(async (scope) => {})`. */
export function isInline({ source: { toks } }: Module, { from }: Span): boolean {
  const isAwaited = toks[from + 1]?.v === 'await';
  return (toks[from]?.v === '(' && !isAwaited) || /^(async|function)$/.test(toks[from]?.v ?? '');
}

/** Names that only stand for another name; `var auth = auth` has no end. */
const MAX_NAMES = 8;

/** The router, or the plugin function taking one, that the argument `span` names. */
export function childAt(app: App, module: Module, span: Span, names = 0): string | undefined {
  if (names > MAX_NAMES) return undefined;
  const { source } = module;
  if (isInline(module, span)) return parameterKey(module, span);
  const chain = firstIn(module, span);
  if (!chain || chain.at > Math.max(span.from + 1, startOf(module, span))) return undefined;
  const key = routerKey(app, module, chain);
  if (key && chain.to >= span.to) return key;
  const place = placeOf(app, module, chain);
  const last = chain.steps.at(-1) ?? chain.root;
  if (place && 'package' in place) {
    // `fp(async (scope) => { … })`: the package hands the function on.
    const [first] = last.call === undefined ? [] : argumentsOf(source, last.call);
    return first && isInline(module, first) ? parameterKey(module, first) : undefined;
  }
  if (!place) return undefined;
  const isImport = /^(require|import)$/.test(chain.root.name) && !chain.steps.length;
  // `use('/x', make())`, `use('/x', require('./x')(db))` and `get router()` give the router, `register(plugin)` the function.
  const isGetter = place.module.source.toks[place.span.from - 1]?.v === 'get';
  const isRun = isGetter || chain.to < span.to || (last.call !== undefined && !isImport);
  const { decl, value } = place;
  const init = value ?? (decl.init === undefined ? undefined : decl);
  if (isRun) return returned(app, place);
  return (
    (init &&
      !isInline(place.module, init) &&
      childAt(app, place.module, { from: init.from, to: init.to }, names + 1)) ||
    parameterKey(place.module, place.span)
  );
}
