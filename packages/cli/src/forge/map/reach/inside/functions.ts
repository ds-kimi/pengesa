import type { Module } from '../../modules/load.ts';
import { argumentsOf, startsStatement } from '../../read/expression.ts';
import { once } from './nearest.ts';

/** A function around some code: where its list of parameters starts, their names, and the function around it. */
export interface Around {
  from: number;
  names: Array<string | undefined>;
  outer?: Around;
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

const bodies = new WeakMap<Module, Map<number, number | undefined>>();
/** A longer way back is kept for each step of it: a line of calls with no `;` is climbed from every one. */
const LONG = 64;

/** Where the body of an arrow without `{ }` starts, when `at` is in one: `(app) => app.get(…)`. */
function arrowBody(module: Module, at: number, open: number): number | undefined {
  const { toks, match } = module.source;
  const known = once(bodies, module, () => new Map<number, number | undefined>());
  const passed: number[] = [];
  let body: number | undefined;
  for (let i = at; i > open; i--) {
    if (known.has(i)) body = known.get(i);
    else if (toks[i]?.v === '=>') body = i + 1;
    if (body !== undefined || known.has(i)) break;
    if (/^[,;]$/.test(toks[i]?.v ?? '') || startsStatement(module.source, i)) break;
    passed.push(i);
    const partner = match[i] as number;
    if (partner >= 0 && partner < i) i = partner;
  }
  if (passed.length > LONG) for (const i of passed) known.set(i, body);
  return body;
}

/** The functions whose body, `{ }` or not, opens in the bracket at `open` and holds `at`, put inside `outer`. */
function within(module: Module, at: number, open: number, outer?: Around): Around | undefined {
  const { toks, match } = module.source;
  let found = outer;
  for (const body of [toks[open]?.v === '{' ? open : undefined, arrowBody(module, at, open)]) {
    const to = body === undefined ? -1 : parametersEnd(module, body);
    const from = toks[to]?.v === ')' ? (match[to] as number) : to;
    if (from < 0) continue;
    const list = from === to ? [{ from }] : argumentsOf(module.source, from);
    const names = list.map((one) => toks[one.from]?.v);
    found = { from, names, ...(found && { outer: found }) };
  }
  return found;
}

const known = new WeakMap<Module, Map<number, Around | undefined>>();

/**
 * The functions around the token `at`, the nearest first. Kept for every
 * bracket: code a thousand brackets deep is otherwise climbed for each name in it.
 */
export function functionsAround(module: Module, at: number): Around | undefined {
  const { parent } = module.source;
  const kept = known.get(module) ?? new Map<number, Around | undefined>();
  known.set(module, kept);
  const path: number[] = [];
  for (let i = parent[at] as number; i >= 0 && !kept.has(i); i = parent[i] as number) path.push(i);
  for (const i of path.reverse()) {
    const open = parent[i] as number;
    kept.set(i, within(module, i, open, kept.get(open)));
  }
  const open = parent[at] as number;
  return within(module, at, open, kept.get(open));
}
