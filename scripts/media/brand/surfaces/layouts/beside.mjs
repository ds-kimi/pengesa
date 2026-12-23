// Wide surfaces: words on one side, something woven on the other.

import { cloth } from '../../drawing/cloth/piece.mjs';
import { HEX } from '../../drawing/colours.mjs';
import { path, stepped } from '../../drawing/stairs.mjs';
import { value } from '../../drawing/value.mjs';
import { markPath } from '../../mark.mjs';
import { column } from '../column.mjs';

/** Cloth on the right, or on both sides when the platform covers the left with a picture. */
function woven({ width, height, box, cell, both }) {
  const from = box.x + box.width + 3 * cell;
  const right = cloth({ x: from, y: 0, width: width - from, height, cell, side: 'left' });
  if (!both) return right;
  const upTo = box.x - 5 * cell;
  const cols = Math.ceil(upTo / cell);
  return (
    right + cloth({ x: upTo - cols * cell, y: 0, width: cols * cell, height, cell, side: 'right' })
  );
}

/** Cloth everywhere, and the words on a plain piece in the middle of it. */
function panel({ width, height, safe, theme, cell }) {
  const [frame, inside] = [5 * cell, 4 * cell].map((more) =>
    stepped(safe.x - more, safe.y - more, safe.width + 2 * more, safe.height + 2 * more, cell, 3),
  );
  const all = cloth({ x: 0, y: 0, width, height, cell, side: 'top' });
  return all + path(HEX.weld, frame) + path(theme.ground, inside);
}

/** The mark, larger than the surface, as a wall one stands in front of. */
function wall({ width, height }) {
  const size = height * 1.36;
  return markPath(HEX.red, width - size * 0.66, (height - size) / 2, size);
}

/** One value along the foot of the surface. */
function row({ height, safe, theme }) {
  const step = height / 62;
  return value({ x: safe.x, y: safe.y + safe.height - 8.5 * step, width: safe.width, step, theme });
}

const ARTS = { cloth: woven, panel, wall, value: row };

/** `words` is how much of the safe width they take. */
export function beside(format, theme, safe) {
  const { art = 'cloth', words = art === 'wall' ? 0.52 : 0.6, height } = format;
  const box = { ...safe, width: safe.width * (art === 'value' ? 1 : words) };
  if (art === 'value') box.height -= height * 0.24;
  const cell = format.cell ?? height / 76;
  return ARTS[art]({ ...format, box, safe, theme, cell }) + column({ ...format, box, theme });
}
