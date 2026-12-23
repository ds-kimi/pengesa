import type { App, Module } from '../../modules/load.ts';
import { placeOf } from '../../reach/follow.ts';
import type { Chain } from '../../read/chains.ts';
import { argumentsOf } from '../../read/expression.ts';
import { textAt } from './name.ts';
import type { Tool } from './tools.ts';

const SDK = /^@modelcontextprotocol\/(?:sdk|server)(?:\/|$)/;

/** True when `module` takes something from the SDK, a type included. */
const usesSdk = ({ imports }: Module): boolean =>
  [...imports.values()].some((link) => 'spec' in link && SDK.test(link.spec ?? ''));

/** True when a package of the app declares the SDK. */
const declaresSdk = ({ packages }: App): boolean =>
  packages.some(({ uses }) => Object.keys(uses).some((name) => SDK.test(name)));

/**
 * True when the step `at` of `chain` is a method of a server of the SDK, or one
 * that a class of the app has from it.
 * Most servers hand it to a function, `(server: McpServer) => …`, where its
 * origin is out of sight. `registerTool` is then enough in an app that has the
 * SDK; for the plainer names the file has to import from it, as TypeScript does.
 */
function isServer(app: App, module: Module, chain: Chain, at: number): boolean {
  const place = placeOf(app, module, { ...chain, steps: chain.steps.slice(0, at + 1) });
  if (place && 'package' in place) return SDK.test(place.package);
  if (place?.decl.kind === 'class') return false;
  return usesSdk(module) || (chain.steps[at]?.name === 'registerTool' && declaresSdk(app));
}

/** `server.registerTool('name', …)`, the older `server.tool('name', …)`, and one handler for all tools. */
export function mcpTools(app: App, module: Module): Tool[] {
  const { source } = module;
  return module.chains.flatMap((chain): Tool[] => {
    const at = chain.steps.findIndex(
      ({ name, call }) =>
        call !== undefined && /^(?:registerTool|tool|setRequestHandler)$/.test(name),
    );
    const { name = '', call } = chain.steps[at] ?? {};
    if (call === undefined || source.toks[call]?.v !== '(') return [];
    const [first, ...others] = argumentsOf(source, call);
    // `registerTool(...one)`: its name is not there to read, and it is a tool.
    const isSpread = first && source.toks[first.from]?.v === '...';
    if (!first || !(others.length || isSpread) || !isServer(app, module, chain, at)) return [];
    const tool = { at: chain.at, work: { from: call, to: source.match[call] as number } };
    if (name === 'setRequestHandler')
      return /^(?:CallToolRequestSchema|tools\/call)$/.test(source.toks[first.to]?.v ?? '')
        ? [tool]
        : [];
    const text = textAt(app, module, first);
    return [{ ...tool, ...(text !== undefined && { name: text }) }];
  });
}
