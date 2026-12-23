// The value of a visitor, and what is left of it when it broke out.
import { HEX } from './colours.mjs';
import { path, stepped } from './stairs.mjs';

/** One value across a width: whole on the left, then in pieces. A piece is never less than a lozenge. */
export function value({ x, y, width, step, theme }) {
  const tall = 7;
  const all = width / step;
  const whole = all * 0.42;
  const shares = all > 90 ? [0.2, 0.5, 0, 0.3] : [0.2, 0.8, 0];
  const falls = [0, -1.5, 1.5, -0.5];
  const spare = all - whole - shares.length * (tall + 3);
  const at = (from, wide, down) =>
    stepped(x + from * step, y + down * step, wide * step, tall * step, step, 3);
  let from = whole + 3;
  const pieces = shares.map((share, i) => {
    const wide = tall + share * spare;
    from += wide + 3;
    return at(from - wide - 3, wide, falls[i]);
  });
  return path(theme.value, at(0, whole, 0)) + path(HEX.red, pieces.join(''));
}
