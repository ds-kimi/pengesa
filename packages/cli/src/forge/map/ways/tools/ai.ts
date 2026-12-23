import type { App, Module } from '../../modules/load.ts';
import { placeOf } from '../../reach/follow.ts';
import type { Chain } from '../../read/chains.ts';
import { argumentsOf, type Span } from '../../read/expression.ts';
import type { Tool } from './tools.ts';

/** True when the object at `span` has `execute`: without one, the app that calls the model runs nothing. */
function runs({ source: { toks, match } }: Module, { from, to }: Span): boolean {
  if (toks[from]?.v !== '{') return false;
  for (let i = from + 1; i < to; i++) {
    if (toks[i]?.v === 'execute' && /^[{,*]$|^async$/.test(toks[i - 1]?.v ?? '')) return true;
    if ((match[i] as number) > i) i = match[i] as number;
  }
  return false;
}

/** The name before `tool(…)`: `weather: tool(…)` or `const weather = tool(…)`. */
function nameBefore({ source: { toks }, decls }: Module, at: number): string | undefined {
  const key = toks[at - 2];
  if (toks[at - 1]?.v === ':' && (key?.k === 'w' || key?.k === 's')) return key.v;
  return [...decls.values()].flat().find(({ init }) => init === at)?.name;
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
    if (!first || !runs(module, first)) return [];
    const name = nameBefore(module, chain.at);
    return [{ at: chain.at, work: first, ...(name !== undefined && { name }) }];
  });
}
