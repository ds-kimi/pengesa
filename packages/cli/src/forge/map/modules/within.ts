import type { Chain } from '../read/chains.ts';
import type { Span } from '../read/expression.ts';
import type { Module } from './load.ts';

/** Where the first chain at or after the token `from` is, found without going through the whole file. */
function placeIn(chains: readonly Chain[], from: number): number {
  let low = 0;
  let high = chains.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((chains[middle] as Chain).at < from) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** The chains that start inside `span`. */
export function chainsIn({ chains }: Module, { from, to }: Span): Chain[] {
  const found: Chain[] = [];
  for (let i = placeIn(chains, from); i < chains.length && (chains[i] as Chain).at <= to; i++)
    found.push(chains[i] as Chain);
  return found;
}

/** The first of them. A callback may hold thousands more, and in it another callback. */
export function firstIn({ chains }: Module, { from, to }: Span): Chain | undefined {
  const first = chains[placeIn(chains, from)];
  return first && first.at <= to ? first : undefined;
}
