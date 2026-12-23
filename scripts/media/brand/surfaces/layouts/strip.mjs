// Surfaces as thin as a line of text: the logo, the words, an end of cloth.

import { cloth } from '../../drawing/cloth/piece.mjs';
import { lines, typeset } from '../../drawing/typeset.mjs';
import { logo } from '../parts.mjs';

export function strip({ width, height, text }, theme) {
  const cell = height / 28;
  const edge = height * 0.22;
  const mark = logo('horizontal', theme.logo, height * (height < 60 ? 0.48 : 0.42));
  const end = Math.max(height * 0.5, width * 0.09);
  const from = edge * 1.4 + mark.width + height * 0.4;
  const set = typeset(text, {
    width: width - from - end - edge * 0.6,
    height: height * 0.8,
    max: height * 0.36,
  });
  return [
    cloth({ x: width - end, y: 0, width: end, height, cell, side: 'left' }),
    mark.draw(edge * 1.4, height * (height < 60 ? 0.26 : 0.29)),
    lines(set, { x: from, y: (height - set.height) / 2, fill: theme.text }),
  ].join('');
}
