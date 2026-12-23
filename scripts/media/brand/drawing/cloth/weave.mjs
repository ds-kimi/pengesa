// Weaves a cloth: one colour for each cell of a grid, written as one path for
// each colour. Cells that touch are joined, or a large picture would weigh
// megabytes.

/** Runs of one colour in a row: `[from, to, colour]`. */
function runs(cols, row, colourAt) {
  const found = [];
  for (let from = 0, to = 0; from < cols; from = to) {
    const colour = colourAt(from, row);
    while (to < cols && colourAt(to, row) === colour) to++;
    if (colour) found.push([from, to, colour]);
  }
  return found;
}

/** Rectangles as `{ x, y, w, h, colour }`; a run that the next row repeats grows down. */
function rectangles(cols, rows, colourAt) {
  const done = [];
  let open = new Map();
  for (let y = 0; y < rows; y++) {
    const next = new Map();
    for (const [from, to, colour] of runs(cols, y, colourAt)) {
      const key = `${from} ${to} ${colour}`;
      const above = open.get(key);
      if (above) above.h++;
      else done.push({ x: from, y, w: to - from, h: 1, colour });
      next.set(key, above ?? done.at(-1));
    }
    open = next;
  }
  return done;
}

/**
 * The cloth as SVG, its first cell at x, y. `colourAt(col, row)` gives a
 * colour, or nothing where the ground shows.
 */
export function weave(cols, rows, cell, colourAt, x = 0, y = 0) {
  const byColour = new Map();
  for (const r of rectangles(cols, rows, colourAt)) {
    const d = `M${r.x} ${r.y}h${r.w}v${r.h}h${-r.w}z`;
    byColour.set(r.colour, (byColour.get(r.colour) ?? '') + d);
  }
  const paths = [...byColour].map(([colour, d]) => `<path fill="${colour}" d="${d}"/>`);
  // Without crisp edges the browser leaves a hair of ground between two colours.
  return `<g transform="translate(${x} ${y}) scale(${cell})" shape-rendering="crispEdges">${paths.join('')}</g>`;
}
