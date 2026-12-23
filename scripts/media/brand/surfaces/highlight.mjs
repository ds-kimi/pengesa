// Covers of the highlights of a profile: one sign, drawn in squares like the
// rest, in the circle that is cut from the middle.

import { weave } from '../drawing/cloth/weave.mjs';
import { HEX } from '../drawing/colours.mjs';
import { path } from '../drawing/stairs.mjs';
import { markPath } from '../mark.mjs';
import { svg } from '../svg.mjs';

/** `o` is paper, `x` is the red of what broke out. No red cross: that emblem is protected. */
const SIGNS = {
  start: [
    'o........',
    '.o.......',
    '..o......',
    '...o.....',
    '..o......',
    '.o.......',
    'o...ooooo',
  ],
  attacks: [
    '.xxxx......',
    'xxxxxx.....',
    '.xxxx......',
    '.......xx..',
    '......xxxx.',
    '.......xx..',
    '..xxx......',
    '.xxxxx.....',
    '..xxx......',
  ],
  forge: [
    'ooooooo..',
    '.oooooooo',
    '..ooooo..',
    '...ooo...',
    '...ooo...',
    '..ooooo..',
    '.ooooooo.',
  ],
  docs: [
    '.ooooooo.',
    '.o.....o.',
    '.o.ooo.o.',
    '.o.....o.',
    '.o.ooo.o.',
    '.o.....o.',
    '.o.o...o.',
    '.o.....o.',
    '.ooooooo.',
  ],
  code: ['..o...o..', '.o.....o.', 'o.......o', '.o.....o.', '..o...o..'],
};

const COLOUR = { o: HEX.paper, x: HEX.red };

export function highlight({ width, height, sign }) {
  const across = width * 0.36;
  const back = path(HEX.night, `M0 0h${width}v${height}H0z`);
  if (sign === 'about') {
    return svg(
      width,
      height,
      back + markPath(HEX.red, (width - across) / 2, (height - across) / 2, across),
    );
  }
  const rows = SIGNS[sign];
  const cell = across / rows[0].length;
  const at = (col, row) => COLOUR[rows[row][col]];
  return svg(
    width,
    height,
    back +
      weave(
        rows[0].length,
        rows.length,
        cell,
        at,
        (width - across) / 2,
        (height - rows.length * cell) / 2,
      ),
  );
}
