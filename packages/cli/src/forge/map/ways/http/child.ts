import { type App, chainsIn, type Module } from '../../modules/load.ts';
import { placeOf } from '../../reach/follow.ts';
import { argumentsOf, type Span } from '../../read/expression.ts';
import { returned } from './router/made.ts';
import { parameterKey, routerKey } from './router/router.ts';

/** True for a function written in place, or in a wrapper: `async (scope) => {}`, `fp(async (scope) => {})`. */
export function isInline({ source: { toks } }: Module, { from }: Span): boolean {
  return toks[from]?.v === '(' || /^(async|function)$/.test(toks[from]?.v ?? '');
}

/** The router, or the plugin function taking one, that the argument `span` names. */
export function childAt(app: App, module: Module, span: Span): string | undefined {
  const { source } = module;
  if (isInline(module, span)) return parameterKey(module, span);
  const chain = chainsIn(module, span)[0];
  if (!chain || chain.at > span.from + 1) return undefined;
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
  // `use('/x', make())` and `use('/x', require('./x')(db))` give the router, `register(plugin)` the function.
  const isRun = chain.to < span.to || (last.call !== undefined && !isImport);
  const { decl, value } = place;
  const init = value ?? (decl.init === undefined ? undefined : decl);
  if (isRun) return returned(app, place);
  return (
    (init &&
      !isInline(place.module, init) &&
      childAt(app, place.module, { from: init.from, to: init.to })) ||
    parameterKey(place.module, place.span)
  );
}
