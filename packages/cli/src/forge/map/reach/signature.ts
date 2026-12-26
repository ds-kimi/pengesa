import type { Dangerous } from '../calls/dangerous.ts';
import type { Module } from '../modules/load.ts';
import type { Span } from '../read/expression.ts';

/** A piece of code: a function, a method, a handler written in place. */
export interface Node extends Span {
  module: Module;
  /** How the code that led here calls it. */
  name: string;
}

/** A function that is called or named, with a digest of what it is given when it is called. */
export interface Lead extends Node {
  print?: string;
}

/** What one piece of code does itself, and where it leads. */
export interface Direct {
  calls: Dangerous[];
  /** A digest of each dangerous call. */
  prints: string[];
  checks: string[];
  leads: Lead[];
}

export type Known = Map<string, Direct>;

export const keyOf = ({ module, from, to }: Node): string => `${module.source.path}:${from}-${to}`;

/** A piece of code that was reached, and from where. A list of names in each would grow with the way. */
export interface Step {
  node: Node;
  before?: Step;
}

/** The functions on the way to `last`, outermost first. */
export function viaOf(last: Step): string[] {
  const names: string[] = [];
  for (let step = last; step.before; step = step.before) names.push(step.node.name);
  return names.reverse();
}

/**
 * The digests of the dangerous calls in `nodes` and of every call that leads
 * to one. An application with one `query(text, values)` of its own has one
 * dangerous call; what a route asks of it is said where it is called.
 */
export function signatureOf(nodes: ReadonlyMap<string, Direct>): string[] {
  // Back from the calls: a set grows while it is read.
  const leading = new Set([...nodes].filter(([, { calls }]) => calls.length).map(([key]) => key));
  if (!leading.size) return [];
  const callers = new Map<string, string[]>();
  for (const [key, { leads }] of nodes)
    for (const to of new Set(leads.map(keyOf))) {
      const list = callers.get(to) ?? [];
      callers.set(to, list);
      list.push(key);
    }
  for (const key of leading) for (const caller of callers.get(key) ?? []) leading.add(caller);
  const prints = [...nodes.values()].flatMap(({ prints: own, leads }) => [
    ...own,
    ...leads.flatMap((lead) => (lead.print && leading.has(keyOf(lead)) ? [lead.print] : [])),
  ]);
  return [...new Set(prints)].sort();
}
