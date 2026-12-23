// Cloth to put windows and icons on: plain, dark, one band of pattern low
// down, and the mark small in it. A clock or a desktop stays readable.
import { mirrored } from '../../drawing/cloth/fold.mjs';
import { weave } from '../../drawing/cloth/weave.mjs';
import { CLOTH, HEX } from '../../drawing/colours.mjs';
import { path } from '../../drawing/stairs.mjs';
import { markPath } from '../../mark.mjs';
import { svg } from '../../svg.mjs';

/** Rows of the band above and below its middle: up to the row of small lozenges, and its line. */
const REACH = 37;

export function wallpaper({ width, height }) {
  const cell = Math.round(Math.min(width / 84, height / 150));
  const cols = 2 * Math.ceil(width / cell / 2);
  const middle = height * 0.7;
  const pattern = mirrored(CLOTH, REACH, cols / 2 + 14);
  // One lozenge is taken out of the middle, where the mark stands.
  const colourAt = (x, y) => {
    const far = Math.abs(x - cols / 2 + 0.5);
    if (Math.abs(y - REACH + 0.5) < 14 && far < 14) return HEX.nightDeep;
    return pattern(x, y);
  };
  const mark = 26 * cell;
  return svg(
    width,
    height,
    [
      path(HEX.night, `M0 0h${width}v${height}H0z`),
      weave(cols, 2 * REACH, cell, colourAt, (width - cols * cell) / 2, middle - REACH * cell),
      markPath(HEX.red, (width - mark) / 2, middle - mark / 2, mark),
    ].join(''),
  );
}
