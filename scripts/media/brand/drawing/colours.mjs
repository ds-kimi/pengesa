// The colours by name, and the cloth every surface is dressed with.
import { COLOURS } from '../tokens/data.mjs';
import { plain, teeth } from './cloth/edges.mjs';
import { half } from './cloth/fold.mjs';
import { lozenges } from './cloth/lozenges.mjs';

export const HEX = Object.fromEntries(
  Object.entries(COLOURS).map(([name, { hex }]) => [name, hex]),
);

const { night, nightDeep, nightLine, thread, threadNight, paper, weld } = HEX;

/** From the middle outward. No red: that is kept for the mark and for what broke out. */
export const CLOTH = [
  half(lozenges(14, [paper, night, thread, thread, nightLine, night, nightDeep]), 'lower'),
  plain(1, thread),
  teeth(4, night, thread),
  plain(1, thread),
  plain(1, night),
  plain(1, weld),
  plain(1, night),
  half(lozenges(6, [threadNight, thread, nightDeep]), 'upper'),
];
