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

/**
 * The digests of the dangerous calls in `nodes` and of every call that leads
 * to one. An application with one `query(text, values)` of its own has one
 * dangerous call; what a route asks of it is said where it is called.
 */
export function signatureOf(nodes: ReadonlyMap<string, Direct>): string[] {
  const leading = new Set([...nodes].filter(([, { calls }]) => calls.length).map(([key]) => key));
  for (let size = -1; size !== leading.size; ) {
    size = leading.size;
    for (const [key, { leads }] of nodes)
      if (leads.some((lead) => leading.has(keyOf(lead)))) leading.add(key);
  }
  const prints = [...nodes.values()].flatMap(({ prints: own, leads }) => [
    ...own,
    ...leads.flatMap((lead) => (lead.print && leading.has(keyOf(lead)) ? [lead.print] : [])),
  ]);
  return [...new Set(prints)].sort();
}
