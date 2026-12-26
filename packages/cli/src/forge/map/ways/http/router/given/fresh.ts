import type { App, Module } from '../../../../modules/load.ts';
import { firstIn } from '../../../../modules/within.ts';
import { declaredAs } from '../../../../reach/inside/around.ts';
import { startOf } from '../../../../reach/inside/field.ts';
import { once } from '../../../../reach/inside/nearest.ts';
import type { Span } from '../../../../read/expression.ts';

const copies = new WeakMap<App, Map<string, string>>();

/** Each call of a function that makes a router, with the router as it is in the code of that function. */
export const copiesIn = (app: App): Map<string, string> => once(copies, app, () => new Map());

/**
 * True when the function at `span` makes the router `key`, which its value at
 * `from` stands for, each time it is called: two of `createRouter()` share no
 * checks. False for one it keeps, `app ??= express()`, or that is made outside.
 */
export function isFresh(module: Module, span: Span, from: number, key: string): boolean {
  const { path, toks } = module.source;
  const at = key.startsWith(`${path}:`) ? Number(key.slice(path.length + 1)) : -1;
  if (!(at >= span.from && at <= span.to)) return false;
  // `once(() => { … })` may call it a single time.
  const isWrapped = toks[span.from]?.k === 'w' && toks[span.from + 1]?.v === '(';
  const isFunction = /^(?:async|function)$/.test(toks[span.from]?.v ?? '');
  if (isWrapped && !isFunction && toks[span.from - 1]?.v === '=') return false;
  const start = startOf(module, { from, to: from });
  const chain = firstIn(module, { from: start, to: start });
  if (!chain) return false;
  if (chain.made || chain.root.call !== undefined) return true;
  const decl = declaredAs(module, chain.root.name, start);
  return decl !== undefined && decl.from > span.from && decl.to <= span.to;
}
