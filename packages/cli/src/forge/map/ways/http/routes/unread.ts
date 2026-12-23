import type { App, Module } from '../../../modules/load.ts';
import type { Chain } from '../../../read/chains.ts';
import { argumentsOf } from '../../../read/expression.ts';
import { objectAt } from './object.ts';

/**
 * True when `chain`, on a router, adds a route that no text spells out:
 * `app[method](path, show)`, `app.route(each)`, `app.openapi(route, show)`,
 * Koa's `register(path, methods, show)`.
 */
export function addsUnread(app: App, module: Module, { steps, to }: Chain): boolean {
  const { source } = module;
  const last = steps.at(-1);
  if (last?.name === '[…]')
    return source.toks[to + 1]?.v === '(' && argumentsOf(source, to + 1).length > 1;
  return steps.some(({ name, call }) => {
    if (call === undefined) return false;
    const args = argumentsOf(source, call);
    if (name === 'openapi') return true;
    if (name === 'register') return args.length > 2 && source.toks[args[1]?.from ?? -1]?.v === '[';
    const [only] = args;
    const isNamed = args.length === 1 && only && source.toks[only.from]?.k === 'w';
    return name === 'route' && isNamed && steps.at(-1)?.name === 'route'
      ? !objectAt(app, module, only)
      : false;
  });
}
