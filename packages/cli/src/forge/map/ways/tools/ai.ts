import { type App, chainsIn, type Module } from '../../modules/load.ts';
import { placeOf } from '../../reach/follow.ts';
import type { Chain } from '../../read/chains.ts';
import { argumentsOf, type Span } from '../../read/expression.ts';
import type { Tool } from './tools.ts';

/** True when the object at `span` has `execute`, or may have it from one that is spread in it. */
function hasExecute({ source: { toks, match } }: Module, { from, to }: Span): boolean {
  for (let i = from + 1; i < to; i++) {
    if (toks[i]?.v === 'execute' && /^[{,*]$|^async$/.test(toks[i - 1]?.v ?? '')) return true;
    if (toks[i]?.v === '...') return true;
    if ((match[i] as number) > i) i = match[i] as number;
  }
  return false;
}

/**
 * True unless what `tool()` is given is seen to have no `execute`: without one,
 * the app that calls the model runs nothing. `tool(definition)` is looked up.
 */
function runs(app: App, module: Module, span: Span): boolean {
  if (module.source.toks[span.from]?.v === '{') return hasExecute(module, span);
  const [chain] = chainsIn(module, { from: span.from, to: span.from });
  const place = chain && chain.to === span.to ? placeOf(app, module, chain) : undefined;
  if (!place || 'package' in place || place.rest.length) return true;
  const { module: there, decl, value } = place;
  const init = value ?? (decl.init === undefined ? undefined : { from: decl.init, to: decl.to });
  const isObject = init && there.source.toks[init.from]?.v === '{';
  return !isObject || hasExecute(there, init);
}

/** The name before `tool(…)`: `weather: tool(…)` or `const weather = tool(…)`. */
function nameBefore({ source: { toks }, decls }: Module, at: number): string | undefined {
  const key = toks[at - 2];
  if (toks[at - 1]?.v === ':' && (key?.k === 'w' || key?.k === 's')) return key.v;
  const name = [...decls.values()].flat().find(({ init }) => init === at)?.name;
  // The reader's own names for `exports.weather =` and for a default export, which has none.
  return (
    name?.replace(/^exports\.(?!default$)/, '').replace(/^export(?:s\.| )default$/, '') || undefined
  );
}

/** `tool({ execute })` and `dynamicTool({ execute })` of the AI SDK. */
export function aiTools(app: App, module: Module): Tool[] {
  const { source } = module;
  return module.chains.flatMap((chain: Chain): Tool[] => {
    const { call } = chain.steps.at(-1) ?? chain.root;
    if (call === undefined || source.toks[call]?.v !== '(') return [];
    const place = placeOf(app, module, chain);
    if (!place || !('package' in place) || place.package !== 'ai') return [];
    if (!/^(?:tool|dynamicTool)$/.test(place.rest.at(-1) ?? place.name)) return [];
    const [first] = argumentsOf(source, call);
    if (!first || !runs(app, module, first)) return [];
    const name = nameBefore(module, chain.at);
    return [{ at: chain.at, work: first, ...(name !== undefined && { name }) }];
  });
}
