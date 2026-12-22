import type { App, Module } from '../modules/load.ts';
import type { Chain } from '../read/chains.ts';
import { lineAt } from './way.ts';

/** `createServer(app)` hands requests to a framework; a function in place answers them. */
function answersItself({ source: { toks } }: Module, { root, steps }: Chain): boolean {
  return [root, ...steps].some(({ name, call }) => {
    if (call === undefined) return false;
    if (name === 'serve') return /^(?:Bun|Deno)$/.test(root.name);
    const isInline = /^(?:\(|async|function)$/.test(toks[call + 1]?.v ?? '');
    return isInline && /^create(?:Secure)?Server$/.test(name);
  });
}

/** Where the app makes a server without a framework: one function answers every path. */
export function serversIn(app: App): string[] {
  return [...app.modules.values()].flatMap((module) =>
    module.chains
      .filter((chain) => answersItself(module, chain))
      .map(({ at }) => `${module.source.path}:${lineAt(module, at)}`),
  );
}
