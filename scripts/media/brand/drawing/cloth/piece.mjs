// A piece of cloth with one finished side.
import { CLOTH, HEX } from '../colours.mjs';
import { mirrored } from './fold.mjs';
import { weave } from './weave.mjs';

/** The selvedge: the bands along the side where the weaver turned back, from outside in. */
function selvedge(deep, along) {
  if (deep < 2) return HEX.thread;
  if (deep === 2 || deep === 9) return HEX.night;
  if (deep === 3 || deep === 8) return HEX.weld;
  if (deep > 9) return undefined;
  const tooth = Math.abs((Math.floor(Math.abs(along)) % 8) - 3.5);
  return tooth < 8 - deep ? HEX.threadNight : HEX.thread;
}

const SELVEDGE = 10;

/**
 * A piece of cloth in a box. `side` is the one that is finished: 'left',
 * 'right' or 'top'. The pattern starts there with a whole lozenge; the other
 * sides are cut by the edge of the picture.
 */
export function cloth({ x, y, width, height, cell, side }) {
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  const top = side === 'top';
  const first = { left: SELVEDGE, right: cols - SELVEDGE, top: Math.round(cols / 2) - 14 }[side];
  const colours = mirrored(CLOTH, top ? SELVEDGE + 14 : Math.round(rows / 2), first);
  const colourAt = (col, row) => {
    const deep = { left: col, right: cols - 1 - col, top: row }[side];
    const along = top ? col - cols / 2 + 0.5 : row - rows / 2 + 0.5;
    return selvedge(deep, along) ?? colours(col, row);
  };
  return weave(cols, rows, cell, colourAt, x, y);
}
