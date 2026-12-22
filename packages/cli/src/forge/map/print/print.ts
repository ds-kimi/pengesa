import { createHash } from 'node:crypto';
import type { Module } from '../modules/load.ts';
import type { Step } from '../read/chains.ts';
import type { Span } from '../read/expression.ts';
import { isLayout, pastBody } from './skip.ts';

/** Values followed from one call; past that the print is of what was read. */
const MAX_VALUES = 40;

function isFunction({ toks }: Module['source'], { from, to }: Span): boolean {
  return toks.slice(from, to + 1).some(({ v }) => v === '=>' || v === 'function');
}

/** The local values that `span` names: `price` in `{ data: { price } }`. */
function valuesNamed(module: Module, { from, to }: Span): Span[] {
  const { source, decls } = module;
  const found: Span[] = [];
  for (let i = from; i <= to; i = pastBody(module, i) + 1) {
    const { k, v } = source.toks[i] as Module['source']['toks'][number];
    if (k !== 'w' || ['.', '?.'].includes(source.toks[i - 1]?.v ?? '')) continue;
    const near = decls
      .get(v)
      ?.findLast(
        ({ kind, scope }) => kind === 'value' && (!scope || (scope.from < i && i < scope.to)),
      );
    // A helper at the top of the file is code of its own, not what the call is given.
    if (near && (near.scope || !isFunction(source, near))) found.push(near);
  }
  return found;
}

/** The tokens of `span` as text, without comments and layout. */
function textOf(module: Module, { from, to }: Span): string {
  const { toks } = module.source;
  const words: string[] = [];
  for (let i = from; i <= to; i = pastBody(module, i) + 1) {
    const { k, v } = toks[i] as Module['source']['toks'][number];
    if (isLayout(module, i)) continue;
    words.push(`${k}${k === 's' || k === 't' ? v.replace(/\s+/g, ' ').trim() : v}`);
  }
  return words.join('\n');
}

/**
 * A short digest of what a call is given, the local values it names
 * included. The same after the code is moved or formatted; another one when
 * the query, or where one of its values comes from, is not what it was.
 */
export function printOf(module: Module, { call }: Step): string {
  const { toks, match } = module.source;
  const from = call ?? 0;
  const spans: Span[] = [{ from, to: Math.max(from, match[from] ?? from) }];
  const seen = new Set<number>([from]);
  for (const span of spans) {
    for (const value of valuesNamed(module, span)) {
      if (seen.has(value.from) || spans.length > MAX_VALUES || !toks[value.from]) continue;
      seen.add(value.from);
      spans.push(value);
    }
  }
  const text = spans.map((span) => textOf(module, span)).join('\n\n');
  return createHash('sha256').update(text).digest('hex').slice(0, 12);
}
