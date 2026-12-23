import type { Module } from '../../../modules/load.ts';
import { argumentsOf, parametersIn, type Span, startsStatement } from '../../../read/expression.ts';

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

/** Where the body of an arrow without `{ }` starts, when `at` is in one: `(app) => app.get(…)`. */
function arrowBody({ source }: Module, at: number, open: number): number | undefined {
  const { toks, match } = source;
  for (let i = at; i > open; i--) {
    if (toks[i]?.v === '=>') return i + 1;
    if (/^[,;]$/.test(toks[i]?.v ?? '') || startsStatement(source, i)) return undefined;
    const partner = match[i] as number;
    if (partner >= 0 && partner < i) i = partner;
  }
  return undefined;
}

/** The function around `at` that has a parameter `name`, as the key of that parameter. */
export function asParameter(module: Module, name: string, at: number): string | undefined {
  const { toks, match, parent, path } = module.source;
  for (let inner = at; inner >= 0; inner = parent[inner] as number) {
    const open = parent[inner] as number;
    const bodies = [arrowBody(module, inner, open), toks[open]?.v === '{' ? open : undefined];
    for (const body of bodies) {
      const to = body === undefined ? -1 : parametersEnd(module, body);
      const from = toks[to]?.v === ')' ? (match[to] as number) : to;
      if (from < 0) continue;
      const index = indexIn(module, { from, to }, name);
      // A name declared further in hides the parameter.
      const isHidden = module.decls
        .get(name)
        ?.some(({ scope }) => scope && scope.from > from && scope.from < at && at < scope.to);
      if (index >= 0) return isHidden ? undefined : `${path}:p${from}:${index}`;
    }
  }
  return undefined;
}
