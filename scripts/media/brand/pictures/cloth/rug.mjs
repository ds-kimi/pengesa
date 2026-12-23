// One rug on a bare floor: three lozenges on a dark field, the gate in the
// middle one, a border of teeth and a fringe at both ends.
import { lozenges } from '../../drawing/cloth/lozenges.mjs';
import { weave } from '../../drawing/cloth/weave.mjs';
import { HEX } from '../../drawing/colours.mjs';
import { markPath } from '../../mark.mjs';
import { svg } from '../../svg.mjs';

const COLS = 212;
const ROWS = 116;
const { night, nightDeep, nightLine, thread, threadNight, paper, weld } = HEX;

const SMALL = lozenges(6, [threadNight, thread, nightDeep], 1);

const MEDALLION = [
  [32, night],
  [35, paper],
  [38, night],
  [40, weld],
  [43, night],
  [49, thread],
  [51, night],
];

/** How far a cell is from the nearest side of the rug. */
const depth = (x, y) => Math.min(x, y, COLS - 1 - x, ROWS - 1 - y);

function border(x, y) {
  const deep = depth(x, y);
  if (deep < 2) return thread;
  if (deep < 3 || deep === 10) return night;
  if (deep < 4 || deep === 9) return weld;
  if (deep > 10) return undefined;
  const [fromSide, fromTop] = [Math.min(x, COLS - 1 - x), Math.min(y, ROWS - 1 - y)];
  if (fromSide < 9 && fromTop < 9) return thread;
  const along = Math.floor(Math.abs(fromTop === deep ? x - COLS / 2 + 0.5 : y - ROWS / 2 + 0.5));
  return Math.abs((along % 10) - 4.5) < 9 - deep ? threadNight : thread;
}

function colourAt(x, y) {
  const edge = border(x, y);
  if (edge) return edge;
  const dy = Math.abs(y - ROWS / 2 + 0.5);
  const reach = Math.min(
    ...[-66, 0, 66].map((at) => {
      const far = Math.abs(x - COLS / 2 - at + 0.5) + dy;
      return at === 0 ? far : far + 22;
    }),
  );
  const ring = MEDALLION.find(([size]) => reach < size)?.[1];
  if (ring) return ring;
  // No small lozenge is cut by the border.
  if (Math.min(x, COLS - 1 - x) < 17) return nightDeep;
  return SMALL.at(x - COLS / 2 + 6, y - ROWS / 2 + 72);
}

function fringe(cell, x, y, way) {
  let d = '';
  for (let row = 0.5; row < ROWS; row += 1.5) {
    d += `M${x} ${(y + row * cell).toFixed(1)}h${way * cell * (row % 2 < 1 ? 6 : 5)}`;
  }
  return `<path stroke="${nightLine}" stroke-width="${(cell * 0.5).toFixed(1)}" d="${d}"/>`;
}

export function rug({ width, height }) {
  const cell = Math.min(width / (COLS + 30), height / (ROWS + 20));
  const x = (width - COLS * cell) / 2;
  const y = (height - ROWS * cell) / 2;
  const mark = 56 * cell;
  return svg(
    width,
    height,
    [
      `<path fill="${HEX.chart}" d="M0 0h${width}v${height}H0z"/>`,
      fringe(cell, x, y, -1),
      fringe(cell, x + COLS * cell, y, 1),
      weave(COLS, ROWS, cell, colourAt, x, y),
      markPath(HEX.red, (width - mark) / 2, (height - mark) / 2, mark),
    ].join(''),
  );
}
