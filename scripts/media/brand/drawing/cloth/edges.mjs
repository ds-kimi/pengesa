// The narrow bands between two rows of lozenges.
import { mod } from './lozenges.mjs';

/** Teeth of `size` cells: one colour above, the other below. */
export function teeth(size, above, below) {
  return {
    height: size,
    at: (x, y) => (Math.abs(mod(x, 2 * size) - size + 0.5) < y + 0.5 ? below : above),
  };
}

export const plain = (height, colour) => ({ height, at: () => colour });
