import type { Module } from '../../../modules/load.ts';
import { type Around, functionsAround } from '../../../reach/inside/functions.ts';
import { parametersIn, type Span } from '../../../read/expression.ts';

/** What identifies the router a function is given as its parameter number `index`. */
export function parameterKey(module: Module, span: Span, index = 0): string | undefined {
  const params = parametersIn(module.source, span);
  return params && `${module.source.path}:p${params.from}:${index}`;
}

/** True for a key that `parameterKey` gives. */
export const isParameter = (key: string): boolean => /:p\d+:\d+$/.test(key);

/** The function around `at` that has a parameter `name`, as the key of that parameter. */
export function asParameter(module: Module, name: string, at: number): string | undefined {
  let inner: Around | undefined = functionsAround(module, at);
  while (inner && !inner.names.includes(name)) inner = inner.outer;
  if (!inner) return undefined;
  const { from, names } = inner;
  // A name declared further in hides the parameter.
  const isHidden = module.decls
    .get(name)
    ?.some(({ scope }) => scope && scope.from > from && scope.from < at && at < scope.to);
  return isHidden ? undefined : `${module.source.path}:p${from}:${names.indexOf(name)}`;
}
