// Slides at 16:9. A slide with `text` is ready; one without is a ground to
// write on, with the selvedge on the side that a title does not need.

import { cloth } from '../drawing/cloth/piece.mjs';
import { HEX } from '../drawing/colours.mjs';
import { path } from '../drawing/stairs.mjs';
import { lines, typeset } from '../drawing/typeset.mjs';
import { svg } from '../svg.mjs';
import { column } from './column.mjs';
import { command, logo } from './parts.mjs';
import { THEMES } from './themes.mjs';

const EDGE = 0.0625;

/** First and last slide: cloth on the right third. */
function cover({ width, height, text, type }, theme) {
  const from = Math.round(width * 0.66);
  const x = width * EDGE;
  const woven = cloth({
    x: from,
    y: 0,
    width: width - from,
    height,
    cell: height / 90,
    side: 'left',
  });
  if (!text) return woven + logo('horizontal', theme.logo, height * 0.07).draw(x, height * 0.1);
  const box = { x, y: height * 0.1, width: from - 2 * x, height: height * 0.8 };
  return woven + column({ box, theme, text, type });
}

/** A slide to fill: a thin band at the foot, the mark in its corner. */
function content({ width, height, text, points = [] }, theme) {
  const x = width * EDGE;
  const cell = height / 180;
  const foot = height - 10 * cell;
  const mark = logo('horizontal', theme.logo, height * 0.045);
  const drawn = [
    cloth({ x: 0, y: foot, width, height: 10 * cell, cell, side: 'top' }),
    mark.draw(width - x - mark.width, foot - height * 0.085),
  ];
  if (text) {
    const title = typeset(text, { width: width * 0.8, height: height * 0.2, max: height * 0.082 });
    drawn.push(lines(title, { x, y: height * 0.1, fill: theme.text }));
  }
  points.forEach(([call, meaning], i) => {
    const y = height * (0.31 + i * 0.135);
    const chip = command(call, height * 0.034, theme);
    const set = typeset(meaning, {
      width: width * 0.62,
      height: height * 0.1,
      max: height * 0.046,
      face: 'text',
    });
    drawn.push(chip.draw(x, y));
    drawn.push(
      lines(set, { x: width * 0.29, y: y + (chip.height - set.height) / 2, fill: theme.text }),
    );
  });
  return drawn.join('');
}

export function slide(format) {
  const { width, height, layout } = format;
  const theme = THEMES[format.theme ?? 'night'];
  const ground = path(theme.ground ?? HEX.night, `M0 0h${width}v${height}H0z`);
  return svg(width, height, ground + (layout === 'content' ? content : cover)(format, theme));
}
