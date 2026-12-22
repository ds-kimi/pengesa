import type { App, Module } from '../../../modules/load.ts';
import { placeOf } from '../../../reach/follow.ts';
import type { Chain } from '../../../read/chains.ts';
import { argumentsOf, parametersIn, type Span } from '../../../read/expression.ts';
import { assignedTo, madeAt } from './made.ts';

/** The parameter `name` is in the list `params`: its place in it, or -1. */
function indexIn({ source }: Module, params: Span, name: string): number {
  if (params.from === params.to) return source.toks[params.from]?.v === name ? 0 : -1;
  return argumentsOf(source, params.from).findIndex(({ from }) => source.toks[from]?.v === name);
}

/** What identifies the router a function is given as its parameter number `index`. */
export function parameterKey(module: Module, span: Span, index = 0): string | undefined {
  const params = parametersIn(module.source, span);
  return params && `${module.source.path}:p${params.from}:${index}`;
}

/** Where the list of parameters of the function whose body opens at `open` ends. */
function parametersEnd({ source: { toks, match } }: Module, open: number): number {
  const isArrow = toks[open - 1]?.v === '=>';
  const start = isArrow ? open - 2 : open - 1;
  // `app => {`, and not the `Promise<void>` of `(app): Promise<void> => {`.
  if (isArrow && toks[start]?.k === 'w' && !/^[:|&.]$/.test(toks[start - 1]?.v ?? '')) return start;
  let i = start;
  for (let left = 30; left > 0 && i > 0; left--) {
    if (toks[i]?.v === ')' && (i === start || toks[i + 1]?.v === ':')) return i;
    const partner = match[i] as number;
    i = partner >= 0 && partner < i ? partner - 1 : i - 1;
  }
  return -1;
}

/** The function around `at` that has a parameter `name`, as the key of that parameter. */
function asParameter(module: Module, name: string, at: number): string | undefined {
  const { toks, match, parent, path } = module.source;
  for (let open = parent[at] as number; open >= 0; open = parent[open] as number) {
    if (toks[open]?.v !== '{') continue;
    const to = parametersEnd(module, open);
    const from = toks[to]?.v === ')' ? (match[to] as number) : to;
    if (from < 0) continue;
    const index = indexIn(module, { from, to }, name);
    if (index >= 0) return `${path}:p${from}:${index}`;
  }
  return undefined;
}

/**
 * What identifies the router `chain` starts from: the place it is made, or
 * the parameter it comes as. Undefined when it is not one.
 */
export function routerKey(app: App, module: Module, chain: Chain, depth = 0): string | undefined {
  const { root, steps, at } = chain;
  const place = placeOf(app, module, { ...chain, steps: [] });
  const key = place && madeAt(app, module, place, at, depth);
  if (key) return key;
  if (!place) {
    const own = assignedTo(app, module, root.name, depth) ?? asParameter(module, root.name, at);
    if (own) return own;
  }
  // `this.app.get(…)`, `routes.users`: the router is a member.
  const [first] = steps;
  if (!first || first.call !== undefined || (place && 'package' in place)) return undefined;
  const member = placeOf(app, module, { ...chain, steps: [first] });
  return member && madeAt(app, module, member, at, depth);
}
