// The faces of the kit, and one line of words as outlines.
import { loadFont } from '../wordmark.mjs';

export const FACES = {
  bold: { pkg: 'space-grotesk', weight: 700, letterSpacing: -0.015, leading: 1.08 },
  text: { pkg: 'space-grotesk', weight: 400, letterSpacing: 0, leading: 1.3 },
  code: { pkg: 'jetbrains-mono', weight: 400, letterSpacing: 0, leading: 1.45 },
  codeBold: { pkg: 'jetbrains-mono', weight: 700, letterSpacing: 0, leading: 1.45 },
};

/** Letters of a face stand this much above the baseline: the middle of a capital is half of it. */
export const CAPITAL = 0.7;

const options = ({ letterSpacing }) => ({ kerning: true, letterSpacing });

export function widthOf(text, size, face = 'bold') {
  const { pkg, weight, ...rest } = FACES[face];
  return loadFont(weight, pkg).getAdvanceWidth(text, size, options(rest));
}

/** One line with its baseline at y; `anchor` 0 starts it at x, 0.5 centres it, 1 ends it there. */
export function line(text, { x, y, size, fill, face = 'bold', anchor = 0 }) {
  const { pkg, weight, ...rest } = FACES[face];
  const left = x - anchor * widthOf(text, size, face);
  const drawn = loadFont(weight, pkg).getPath(text, left, y, size, options(rest));
  return `<path fill="${fill}" d="${drawn.toPathData(size > 40 ? 1 : 2)}"/>`;
}
