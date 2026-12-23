import type { Module } from '../modules/load.ts';
import type { Step } from '../read/chains.ts';
import { argumentsOf, type Span } from '../read/expression.ts';
import type { Source } from '../read/lex/tokens.ts';
import { SQL_TEXT } from './tables.ts';

/** True when a call at `step` is given SQL written on the spot. */
export function takesSql({ toks }: Source, { call }: Step): boolean {
  if (call === undefined) return false;
  const at = toks[call]?.v === '`' || toks[call + 1]?.v !== '`' ? call + 1 : call + 2;
  const tok = toks[at];
  return (tok?.k === 's' || tok?.k === 't') && SQL_TEXT.test(tok.v);
}

/** The value of the local `name`, when the code around `at` declares it. */
function localValue({ decls }: Module, name: string, at: number): Span | undefined {
  const near = decls.get(name)?.filter(({ scope }) => !scope || (scope.from < at && at < scope.to));
  return near?.findLast(({ kind, member }) => kind === 'value' && member === undefined);
}

/**
 * True when the text of the call is put together from values: a template
 * with `${}` in it, or a `+`, written there or in a variable next to it. A
 * tagged template is not: its values are bound, which is what the tag is for.
 */
export function isBuilt(module: Module, { call, name }: Step): boolean {
  const { toks } = module.source;
  if (call === undefined || toks[call]?.v === '`') return false;
  const [first] = argumentsOf(module.source, call);
  if (!first) return false;
  const only = first.from === first.to && toks[first.from]?.k === 'w';
  const local = only ? localValue(module, toks[first.from]?.v as string, call) : undefined;
  const { from, to } = local ?? first;
  const inside = toks.slice(from, to + 1);
  if (inside.some(({ v }) => v === 'function' || v === '=>') || inside[0]?.v === '{') return false;
  if (inside.some(({ k, v }) => k === 'p' && (v === '${' || v === '+'))) return true;
  // `$queryRawUnsafe(query)`: nothing here says it is a fixed text.
  return /Unsafe$|^unsafe$/.test(name) && inside[0]?.k !== 's' && inside[0]?.v !== '`';
}

const ROWS = /^(?:then|catch|finally|map|filter|find|forEach)$/;

/** The last call that builds the query: what follows takes the rows. */
export function lastOf(steps: readonly Step[]): number | undefined {
  const end = steps.findIndex(({ name }, i) => i > 0 && ROWS.test(name));
  return steps.slice(0, end < 0 ? undefined : end).findLast(({ call }) => call !== undefined)?.call;
}
