// The bands of a kilim. Each is a height in cells and a colour for a cell; a
// cloth is a stack of them. This one is lozenges, one inside the other.

export const mod = (a, b) => ((a % b) + b) % b;

/** Lozenges side by side, `colours` from the middle out; `offset` moves every other row by half. */
export function lozenges(size, colours, rows = 1, offset = 0) {
  const height = 2 * size;
  return {
    height: height * rows,
    at(x, y) {
      const shift = Math.floor(y / height) % 2 ? offset : 0;
      const dx = Math.abs(mod(x + shift, height) - size + 0.5);
      const dy = Math.abs(mod(y, height) - size + 0.5);
      return colours[Math.min(colours.length - 1, Math.floor((dx + dy) / (size / colours.length)))];
    },
  };
}
