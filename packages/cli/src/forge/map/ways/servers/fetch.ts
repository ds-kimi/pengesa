import type { App, Module } from '../../modules/load.ts';
import { chainsIn, firstIn } from '../../modules/within.ts';
import { placeOf, placeOfTarget } from '../../reach/follow.ts';
import { exported } from '../../reach/resolve.ts';
import type { Span } from '../../read/expression.ts';
import { routerKey } from '../http/router/router.ts';

/** True for a function written at `span`, or one of the app that it names. `app` of a framework is none. */
export function isFunction(app: App, module: Module, { from, to }: Span): boolean {
  const { toks } = module.source;
  if (/^(?:\(|async|function)$/.test(toks[from]?.v ?? '') || toks[from + 1]?.v === '=>')
    return true;
  const chain = firstIn(module, { from, to: from });
  const place = chain && chain.to === to ? placeOf(app, module, chain) : undefined;
  if (!place || 'package' in place) return false;
  const { decl, value, module: there } = place;
  if (decl.kind === 'function') return true;
  const init = value ?? (decl.init === undefined ? undefined : decl);
  return (
    init !== undefined && /^(?:\(|async|function)$/.test(there.source.toks[init.from]?.v ?? '')
  );
}

/** Where `export default { fetch() { … } }` answers, as Workers and Bun take it. Not when it asks a router. */
export function fetchIn(app: App, module: Module): number[] {
  const target = module.exports.has('default') ? exported(app, module, 'default') : undefined;
  // `const worker = { … }; export default worker`.
  const place = target && placeOfTarget(app, target);
  if (!place || 'package' in place || place.module !== module) return [];
  const { decl } = place;
  const own = decl.members.get('fetch');
  if (decl.kind !== 'value' || !own) return [];
  const { toks } = module.source;
  const isMethod = toks[own.from + 1]?.v === '(';
  if (!isMethod && !isFunction(app, module, { from: own.from + 2, to: own.to })) return [];
  const asksRouter = chainsIn(module, own).some(
    (chain) =>
      chain.steps.some(({ name }) => name === 'fetch') &&
      routerKey(app, module, chain) !== undefined,
  );
  return asksRouter ? [] : [own.from];
}
