// Stacks bands into a cloth.
import { mod } from './lozenges.mjs';

/** Half of a band, which the fold of the cloth completes: the lower one to begin with, the upper to end. */
export const half = ({ height, at }, which) => ({
  height: height / 2,
  at: (x, y) => at(x, which === 'lower' ? y + height / 2 : y),
});

/**
 * The bands from the middle of a cloth outward. After the last they come
 * back in the other order, as in a cloth folded and folded again.
 */
export function mirrored(bands, middleRow, middleCol = 0) {
  const total = bands.reduce((sum, band) => sum + band.height, 0);
  return (col, row) => {
    const far = mod(row >= middleRow ? row - middleRow : middleRow - 1 - row, 2 * total);
    let y = far < total ? far : 2 * total - 1 - far;
    const band = bands.find(({ height }) => {
      if (y < height) return true;
      y -= height;
      return false;
    });
    return band.at(col - middleCol, y);
  };
}
