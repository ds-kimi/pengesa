// Square and tall surfaces: words above, the cloth under them. On a story
// the cloth is what the platform covers with its buttons.

import { cloth } from '../../drawing/cloth/piece.mjs';
import { value } from '../../drawing/value.mjs';
import { column } from '../column.mjs';

export function stack(format, theme, safe) {
  const { width, height, art = 'cloth', words = 0.68 } = format;
  const cell = format.cell ?? width / 72;
  const foot = Math.min(safe.y + safe.height, height * words);
  const box = { ...safe, height: foot - safe.y };
  const under =
    art === 'value'
      ? value({
          x: safe.x,
          y: foot + (height - foot) * 0.32,
          width: width - 2 * safe.x,
          step: width / 84,
          theme,
        })
      : cloth({ x: 0, y: foot + cell, width, height: height - foot - cell, cell, side: 'top' });
  return under + column({ align: 0, ...format, box, theme });
}
