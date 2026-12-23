// Logo, words and command, one under the other, inside a box they never leave.
import { lines, typeset } from '../drawing/typeset.mjs';
import { command, logo } from './parts.mjs';

/** Draws `[height, space after, draw]` one under the other. */
function place(parts, box, align) {
  const total = parts.reduce((sum, [height, after]) => sum + height + after, 0);
  let y = box.y + (box.height - total) * align;
  return parts.map(([height, after, draw]) => {
    y += height + after;
    return draw(y - height - after);
  });
}

/**
 * `align` is where the column sits when the box is taller: 0 at the top, 0.5
 * in the middle. Everything is measured with `u`, a tenth of the side of a
 * square as large as the box.
 */
export function column({ box, theme, text, type, align = 0.5, large = 1 }) {
  const u = Math.sqrt(box.width * box.height) / 10;
  const gap = u * 0.6;
  const markHeight = Math.max(20, u * 0.85);
  const mark = logo('horizontal', theme.logo, markHeight);
  const typed = type && command(type, Math.max(11, u * 0.4), theme);
  if (typed?.width > box.width) throw new Error(`"${type}" is wider than its box`);
  const height = box.height - markHeight - gap - (typed ? typed.height + gap : 0);
  const set = typeset(text, { width: box.width, height, max: u * 1.45 * large });
  const parts = [
    [markHeight, gap, (y) => mark.draw(box.x, y)],
    [set.height, typed ? gap : 0, (y) => lines(set, { x: box.x, y, fill: theme.text })],
  ];
  if (typed) parts.push([typed.height, 0, (y) => typed.draw(box.x, y)]);
  return place(parts, box, align).join('');
}
