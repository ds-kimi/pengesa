import { type App, chainsIn, type Module } from '../modules/load.ts';
import { placeOf } from '../reach/follow.ts';
import { expressionEnd, type Span } from '../read/expression.ts';
import { pastBody } from './skip.ts';

function isFunction({ toks }: Module['source'], { from, to }: Span): boolean {
  return toks.slice(from, to + 1).some(({ v }) => v === '=>' || v === 'function');
}

export interface Value extends Span {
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

/** What `name` is given after it is declared: `where += …`, `parts.push(…)`. */
function addedTo(module: Module, name: string, scope: Span | undefined): Value[] {
  const { toks, match } = module.source;
  return (scope ? chainsIn(module, scope) : []).flatMap(({ root, steps, to }) => {
    if (root.name !== name) return [];
    const [step] = steps;
    if (step?.call !== undefined && /^(?:push|unshift|splice)$/.test(step.name))
      return [{ module, from: step.call, to: match[step.call] as number }];
    const eq = to + (toks[to + 1]?.v === '=' ? 1 : 2);
    const isSet = !steps.length && toks[eq]?.v === '=' && !/^[=>]$/.test(toks[eq + 1]?.v ?? '');
    const isJoined = eq === to + 1 || /^[+?|&]$/.test(toks[to + 1]?.v ?? '');
    return isSet && isJoined
      ? [{ module, from: eq + 1, to: expressionEnd(module.source, eq + 1) }]
      : [];
  });
}

/** The values that `span` names: `price` in `{ data: { price } }`, a query text of another file. */
export function valuesNamed(app: App, { module, from, to }: Value): Value[] {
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
      found.push({ module, from: near.from, to: near.to }, ...addedTo(module, v, near.scope));
    else if (!near) found.push(...importedText(app, module, i));
  }
  return found;
}
