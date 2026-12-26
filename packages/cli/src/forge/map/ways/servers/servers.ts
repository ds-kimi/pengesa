import type { App, Module } from '../../modules/load.ts';
import { firstIn } from '../../modules/within.ts';
import { placeOf } from '../../reach/follow.ts';
import type { Chain } from '../../read/chains.ts';
import { argumentsOf } from '../../read/expression.ts';
import { lineAt } from '../way.ts';
import { fetchIn, isFunction } from './fetch.ts';

/** True when `chain` starts from a server that Node makes: `http.createServer()`, or a name for one. */
function isServer(app: App, module: Module, chain: Chain): boolean {
  const makes = ({ root, steps }: Chain) =>
    [root, ...steps].some(({ name }) => /^create(?:Secure)?Server$/.test(name));
  if (makes(chain)) return true;
  const place = placeOf(app, module, { ...chain, steps: [] });
  if (!place || 'package' in place || place.decl.init === undefined) return false;
  const made = firstIn(place.module, place.decl);
  return made !== undefined && makes(made);
}

/** `createServer(app)` hands requests to a framework; a function of the app answers them. */
function answersItself(app: App, module: Module, chain: Chain): boolean {
  const { root, steps, made } = chain;
  return [root, ...steps].some(({ name, call }) => {
    if (call === undefined) return false;
    if (name === 'serve') return /^(?:Bun|Deno)$/.test(root.name);
    const isMade = /^create(?:Secure)?Server$/.test(name) || (made && name === 'Server');
    const args = argumentsOf(module.source, call);
    const event = args[0] && module.source.toks[args[0].from]?.v;
    const listens = /^(?:on|once|addListener)$/.test(name) && event === 'request';
    if (!isMade && !(listens && isServer(app, module, chain))) return false;
    return args.some((arg) => isFunction(app, module, arg));
  });
}

/** Where the app makes a server without a framework: one function answers every path. */
export function serversIn(app: App): string[] {
  return [...app.modules.values()].flatMap((module) =>
    [
      ...module.chains.filter((chain) => answersItself(app, module, chain)).map(({ at }) => at),
      ...fetchIn(app, module),
    ].map((at) => `${module.source.path}:${lineAt(module, at)}`),
  );
}
