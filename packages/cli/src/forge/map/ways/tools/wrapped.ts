import type { App, Module } from '../../modules/load.ts';
import { placeOf } from '../../reach/follow.ts';
import { argumentsOf } from '../../read/expression.ts';
import { textAt } from './name.ts';
import type { Tool } from './tools.ts';

/** `guardTool('name', …)`, for a tool given to a library the map does not know. */
export function wrappedTools(app: App, module: Module): Tool[] {
  const { source } = module;
  return module.chains.flatMap((chain): Tool[] => {
    const { call } = chain.steps.at(-1) ?? chain.root;
    if (call === undefined || source.toks[call]?.v !== '(') return [];
    const place = placeOf(app, module, chain);
    if (!place || !('package' in place) || !/^pengesa(?:\/|$)/.test(place.package)) return [];
    if ((place.rest.at(-1) ?? place.name) !== 'guardTool') return [];
    const name = textAt(app, module, argumentsOf(source, call)[0]);
    const work = { from: call, to: source.match[call] as number };
    return [{ at: chain.at, work, guards: true, ...(name !== undefined && { name }) }];
  });
}
