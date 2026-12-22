import { createHash } from 'node:crypto';
import { type App, chainsIn, type Module } from '../modules/load.ts';
import { placeOf } from '../reach/follow.ts';
import type { Step } from '../read/chains.ts';
import type { Span } from '../read/expression.ts';
import { isLayout, pastBody } from './skip.ts';

/** Values followed from one call; past that the print is of what was read. */
const MAX_VALUES = 40;

function isFunction({ toks }: Module['source'], { from, to }: Span): boolean {
  return toks.slice(from, to + 1).some(({ v }) => v === '=>' || v === 'function');
}

interface Value extends Span {
  module: Module;
}

/** The text that the imported name at `at` stands for: `FIND`, `queries.find`. Anything else is code of its own. */
function importedText(app: App, module: Module, at: number): Value[] {
  const [chain] = chainsIn(module, { from: at, to: at });
  if (!chain || !module.imports.has(chain.root.name) || chain.root.call !== undefined) return [];
  const place = placeOf(app, module, chain);
  if (!place || 'package' in place || (!place.value && place.decl.init === undefined)) return [];
  const { from, to } = place.value ?? place.decl;
  const first = place.module.source.toks[from];
  const isTagged = place.module.source.toks[from + 1]?.v === '`';
  const isText = first?.k === 's' || first?.v === '`' || isTagged;
  return isText ? [{ module: place.module, from, to }] : [];
}

/** The values that `span` names: `price` in `{ data: { price } }`, a query text of another file. */
function valuesNamed(app: App, { module, from, to }: Value): Value[] {
  const { source, decls } = module;
  const found: Value[] = [];
  for (let i = from; i <= to; i = pastBody(module, i) + 1) {
    const { k, v } = source.toks[i] as Module['source']['toks'][number];
    if (k !== 'w' || ['.', '?.'].includes(source.toks[i - 1]?.v ?? '')) continue;
    const near = decls
      .get(v)
      ?.findLast(
        ({ kind, scope }) => kind === 'value' && (!scope || (scope.from < i && i < scope.to)),
      );
    // A helper at the top of the file is code of its own, not what the call is given.
    if (near && (near.scope || !isFunction(source, near)))
      found.push({ module, from: near.from, to: near.to });
    else if (!near) found.push(...importedText(app, module, i));
  }
  return found;
}

/** The tokens of `span` as text, without comments and layout. */
function textOf({ module, from, to }: Value): string {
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
export function printOf(app: App, module: Module, { call }: Step): string {
  const { match } = module.source;
  const from = call ?? 0;
  const spans: Value[] = [{ module, from, to: Math.max(from, match[from] ?? from) }];
  const seen = new Set([`${module.source.path}:${from}`]);
  for (const span of spans) {
    for (const value of valuesNamed(app, span)) {
      const key = `${value.module.source.path}:${value.from}`;
      if (seen.has(key) || spans.length > MAX_VALUES) continue;
      if (!value.module.source.toks[value.from]) continue;
      seen.add(key);
      spans.push(value);
    }
  }
  const text = spans.map(textOf).join('\n\n');
  return createHash('sha256').update(text).digest('hex').slice(0, 12);
}
