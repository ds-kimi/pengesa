// The question pengesa asks of a value: is it still one piece? Rows of values
// that are, and one that came apart.
import { HEX } from '../../drawing/colours.mjs';
import { path, stepped } from '../../drawing/stairs.mjs';
import { svg } from '../../svg.mjs';

/** Lengths of the values in cells; `x` is where one starts. The broken row is in the middle. */
const ROWS = [
  [
    [-6, 26],
    [26, 17],
    [49, 39],
    [94, 30],
  ],
  [
    [4, 34],
    [44, 22],
    [72, 31],
    [109, 24],
  ],
  [
    [-9, 21],
    [18, 40],
    [64, 19],
    [89, 38],
  ],
  [[2, 27]],
  [
    [-4, 32],
    [34, 24],
    [64, 36],
    [106, 25],
  ],
  [
    [7, 19],
    [32, 37],
    [75, 21],
    [102, 30],
  ],
  [
    [-8, 39],
    [37, 20],
    [63, 28],
    [97, 36],
  ],
];

/** What the broken value became: `[x, y, width]` in cells, falling out of its row. */
const PIECES = [
  [40, 0, 13],
  [57, -1.5, 21],
  [83, 1.5, 9],
  [97, -1, 15],
  [118, 2, 7],
];

function chart(width, height, cell) {
  let d = '';
  for (let x = 0; x <= width; x += 2 * cell) d += `M${x} 0V${height}`;
  for (let y = 0; y <= height; y += 2 * cell) d += `M0 ${y}H${width}`;
  return `<path stroke="${HEX.chartLine}" stroke-width="${cell / 12}" d="${d}"/>`;
}

export function breaks({ width, height }) {
  const cell = width / 128;
  const tall = 7 * cell;
  const gap = (height - ROWS.length * tall) / (ROWS.length + 1);
  const top = (row) => gap + row * (tall + gap);
  const piece = (x, y, w) => stepped(x * cell, y, w * cell, tall, cell, 3);
  const whole = ROWS.flatMap((row, i) => row.map(([x, w]) => piece(x, top(i), w)));
  const broken = PIECES.map(([x, y, w]) => piece(x, top(3) + y * cell, w));
  return svg(
    width,
    height,
    [
      path(HEX.paper, `M0 0h${width}v${height}H0z`),
      chart(width, height, cell),
      path(HEX.thread, whole.join('')),
      path(HEX.red, broken.join('')),
    ].join(''),
  );
}
