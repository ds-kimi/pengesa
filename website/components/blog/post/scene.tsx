'use client';

import { figures } from './figures.tsx';

/** A figure that was made for one post. Its code is a file of its own, asked for by that post only. */
export function Scene({ from, given }: { from: string; given: { description: string } }) {
  const Figure = figures[from];
  if (!Figure) throw new Error(`${from} is not in the list of figures: start again`);
  return <Figure {...given} />;
}
