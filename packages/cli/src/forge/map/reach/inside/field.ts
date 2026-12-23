import { chainsIn, type Module } from '../../modules/load.ts';
import type { Decl } from '../../read/declare.ts';
import { argumentsOf, expressionEnd, type Span } from '../../read/expression.ts';

/** `name: value` and `name = value` without the name; in a class, what is after `:` is only a type. */
export function writtenAt({ source }: Module, decl: Decl, { from, to }: Span): Span {
  const { toks, match } = source;
  let mark = from + 1;
  while (mark < to && /^[?!]$/.test(toks[mark]?.v ?? '')) mark++;
  if (to <= mark || !/^[:=]$/.test(toks[mark]?.v ?? '')) return { from, to };
  for (let i = mark; decl.kind === 'class' && i < to; i = Math.max(i, match[i] as number) + 1)
    if (toks[i]?.v === '=') return { from: i + 1, to };
  return { from: mark + 1, to };
}

/** The value of `this.name = value` somewhere in the class `decl`. */
function assignedIn(module: Module, decl: Decl, name: string): Span | undefined {
  const { source } = module;
  const { toks } = source;
  const set = chainsIn(module, decl).find(
    ({ root, steps, to }) =>
      root.name === 'this' &&
      steps.length === 1 &&
      steps[0]?.name === name &&
      toks[to + 1]?.v === '=' &&
      toks[to + 2]?.v !== '=',
  );
  return set && { from: set.to + 2, to: expressionEnd(source, set.to + 2) };
}

/** The type of `constructor(private readonly name: Type)`, which declares the field as well. */
function takenByConstructor({ source }: Module, decl: Decl, name: string): Span | undefined {
  const { toks } = source;
  const made = decl.members.get('constructor');
  if (!made || toks[made.from + 1]?.v !== '(') return undefined;
  for (const { from, to } of argumentsOf(source, made.from + 1)) {
    let i = from;
    while (/^(private|public|protected|readonly|override)$/.test(toks[i]?.v ?? '')) i++;
    if (i > from && toks[i]?.v === name && toks[i + 1]?.v === ':') return { from: i + 2, to };
  }
  return undefined;
}

/** What the class `decl` keeps as `name` without a value next to the name, the best answer first. */
export function fieldValues(module: Module, decl: Decl, name: string): Span[] {
  if (decl.kind !== 'class' || !name) return [];
  const found = [assignedIn(module, decl, name), takenByConstructor(module, decl, name)];
  return found.filter((span) => span !== undefined);
}

/** The first token of a value, past `await`, `new` and the bracket of `(await import('./x')).default`. */
export function startOf({ source: { toks } }: Module, { from }: Span): number {
  let start = from;
  while (
    /^(?:await|new)$/.test(toks[start]?.v ?? '') ||
    (toks[start]?.v === '(' && toks[start + 1]?.v === 'await')
  )
    start++;
  return start;
}
