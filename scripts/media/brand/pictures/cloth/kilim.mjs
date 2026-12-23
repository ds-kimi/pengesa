// A whole wall of weaving, and one gate in it.
import { mirrored } from '../../drawing/cloth/fold.mjs';
import { weave } from '../../drawing/cloth/weave.mjs';
import { CLOTH, HEX } from '../../drawing/colours.mjs';
import { markPath } from '../../mark.mjs';
import { svg } from '../../svg.mjs';

const RINGS = [
  [36, HEX.night],
  [39, HEX.paper],
  [43, HEX.night],
  [45, HEX.weld],
  [49, HEX.night],
  [58, HEX.thread],
  [61, HEX.night],
];

export function kilim({ width, height, cells = 120 }) {
  const cell = Math.min(width, height) / cells;
  const cols = 2 * Math.ceil(width / cell / 2);
  const rows = 2 * Math.ceil(height / cell / 2);
  const field = mirrored(CLOTH, rows / 2, cols / 2 + 14);
  const colourAt = (x, y) => {
    const far = Math.abs(x - cols / 2 + 0.5) + Math.abs(y - rows / 2 + 0.5);
    return RINGS.find(([reach]) => far < reach)?.[1] ?? field(x, y);
  };
  const cloth = weave(
    cols,
    rows,
    cell,
    colourAt,
    (width - cols * cell) / 2,
    (height - rows * cell) / 2,
  );
  // Eight cells to a step of the mark, so that its stairs lie on the weave.
  const mark = 64 * cell;
  return svg(
    width,
    height,
    `${cloth}${markPath(HEX.red, (width - mark) / 2, (height - mark) / 2, mark)}`,
  );
}
