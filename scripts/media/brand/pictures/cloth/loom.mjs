// A cloth still on the loom: the threads hang, the pattern climbs row by row,
// and the value of a visitor is the shuttle: one piece, it goes through.
import { mirrored } from '../../drawing/cloth/fold.mjs';
import { weave } from '../../drawing/cloth/weave.mjs';
import { CLOTH, HEX } from '../../drawing/colours.mjs';
import { lozenge, path } from '../../drawing/stairs.mjs';
import { svg } from '../../svg.mjs';

/** Vertical threads, one for every second cell. */
function warp(width, height, cell) {
  let d = '';
  for (let x = cell; x < width; x += 2 * cell) d += `M${x.toFixed(1)} 0V${height}`;
  return `<path stroke="${HEX.thread}" stroke-width="${(cell / 3).toFixed(1)}" d="${d}"/>`;
}

export function loom({ width, height, cells = 108 }) {
  const cell = height / cells;
  const cols = Math.ceil(width / cell);
  const top = Math.round(cells * 0.5);
  const cloth = mirrored(CLOTH, Math.round(cells * 0.79), Math.round(cols / 2));
  // The row under the shuttle is woven only as far as the shuttle came.
  const reach = Math.round(cols * 0.56);
  const rowHeight = 6;
  const colourAt = (x, y) =>
    y >= top || (y >= top - rowHeight && x < reach) ? cloth(x, y) : undefined;
  const shuttle = { x: (reach + 18) * cell, y: (top - rowHeight / 2) * cell };
  return svg(
    width,
    height,
    [
      path(HEX.paper, `M0 0h${width}v${height}H0z`),
      warp(width, height, cell),
      weave(cols, cells, cell, colourAt),
      path(HEX.paper, lozenge(shuttle.x, shuttle.y, cell, 5, 34 * cell)),
      path(HEX.thread, lozenge(shuttle.x, shuttle.y, cell, 4, 34 * cell)),
      path(HEX.threadNight, lozenge(shuttle.x, shuttle.y, cell, 1, 26 * cell)),
    ].join(''),
  );
}
