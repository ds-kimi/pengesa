import { createHash } from 'node:crypto';
import type { App, Module } from '../modules/load.ts';
import type { Step } from '../read/chains.ts';
import { isLayout, pastBody } from './skip.ts';
import { type Value, valuesNamed } from './values.ts';

/** Values followed from one call; past that the print is of what was read. */
const MAX_VALUES = 40;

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
 * `last` is the call that ends it: `where` in `update(users).set(…).where(…)`.
 */
export function printOf(
  app: App,
  module: Module,
  { call }: Step,
  last: number | undefined = call,
): string {
  if (call === undefined || last === undefined) return digestOf('named');
  const { match } = module.source;
  const from = call;
  const spans: Value[] = [{ module, from, to: Math.max(from, match[last] ?? last) }];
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
  return digestOf(spans.map(textOf).join('\n\n'));
}

const digestOf = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 12);
