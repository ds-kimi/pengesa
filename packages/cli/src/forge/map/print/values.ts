import type { App, Module } from '../modules/load.ts';
import { chainsIn, firstIn } from '../modules/within.ts';
import { placeOf } from '../reach/follow.ts';
import type { Decl } from '../read/declare.ts';
import { expressionEnd, type Span } from '../read/expression.ts';
import { pastBody } from './skip.ts';

function isFunction({ toks }: Module['source'], { from, to }: Span): boolean {
  return toks.slice(from, to + 1).some(({ v }) => v === '=>' || v === 'function');
}

export interface Value extends Span {
  module: Module;
}

/** The text, object or list that the imported name at `at` stands for: `FIND`, `filters.own`. Anything else is code of its own. */
function importedValue(app: App, module: Module, at: number): Value[] {
  const chain = firstIn(module, { from: at, to: at });
  if (!chain || !module.imports.has(chain.root.name) || chain.root.call !== undefined) return [];
  const place = placeOf(app, module, chain);
  if (!place || 'package' in place || (!place.value && place.decl.init === undefined)) return [];
  const { from, to } = place.value ?? place.decl;
  const { toks } = place.module.source;
  const isPlain = toks[from]?.k === 's' || /^[`{[]$/.test(toks[from]?.v ?? '');
  const isValue = isPlain || toks[from + 1]?.v === '`';
  return isValue && !isFunction(place.module.source, { from, to })
    ? [{ module: place.module, from, to }]
    : [];
}

/** What `name` is given after it is declared: `where += …`, `where.owner = …`, `parts.push(…)`. */
function addedTo(module: Module, name: string, scope: Span | undefined): Value[] {
  const { toks, match } = module.source;
  return (scope ? chainsIn(module, scope) : []).flatMap(({ at, root, steps, to }) => {
    const [step] = steps;
    // `Object.assign(where, { … })`.
    const isAssign = root.name === 'Object' && step?.name === 'assign' && step.call !== undefined;
    if (isAssign && toks[(step.call as number) + 1]?.v === name)
      return [{ module, from: step.call as number, to: match[step.call as number] as number }];
    if (root.name !== name) return [];
    if (step?.call !== undefined && /^(?:push|unshift|splice)$/.test(step.name))
      return [{ module, from: step.call, to: match[step.call] as number }];
    if (toks[at - 1]?.v === 'delete') return [{ module, from: at - 1, to }];
    const eq = to + (toks[to + 1]?.v === '=' ? 1 : 2);
    const isSet = toks[eq]?.v === '=' && !/^[=>]$/.test(toks[eq + 1]?.v ?? '');
    const isJoined = eq === to + 1 || /^[+?|&]$/.test(toks[to + 1]?.v ?? '');
    const from = steps.length ? at : eq + 1;
    return isSet && isJoined ? [{ module, from, to: expressionEnd(module.source, eq + 1) }] : [];
  });
}

/** The values that `span` names: `price` in `{ data: { price } }`, a query text of another file. */
export function valuesNamed(app: App, { module, from, to }: Value): Value[] {
  const { source, decls } = module;
  const found: Value[] = [];
  // Written a second time, a name stands for the same: `[a, a]`.
  const seen = new Set<Decl>();
  for (let i = from; i <= to; i = pastBody(module, i) + 1) {
    const { k, v } = source.toks[i] as Module['source']['toks'][number];
    if (k !== 'w' || ['.', '?.'].includes(source.toks[i - 1]?.v ?? '')) continue;
    const near = decls
      .get(v)
      ?.findLast(
        ({ kind, scope }) => kind === 'value' && (!scope || (scope.from < i && i < scope.to)),
      );
    if (near && seen.has(near)) continue;
    if (near) seen.add(near);
    // A helper at the top of the file is code of its own, not what the call is given.
    if (near && (near.scope || !isFunction(source, near)))
      found.push({ module, from: near.from, to: near.to }, ...addedTo(module, v, near.scope));
    else if (!near) found.push(...importedValue(app, module, i));
  }
  return found;
}
