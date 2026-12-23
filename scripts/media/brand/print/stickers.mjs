// A4 sheet of stickers. The thin line is where the knife goes; each ground
// goes 2 mm past it.
import { SLOGAN } from '../../copy.mjs';
import { HEX } from '../drawing/colours.mjs';
import { path, stepped } from '../drawing/stairs.mjs';
import { THEMES } from '../surfaces/themes.mjs';
import { broken, centred, only, typed, words } from './faces.mjs';
import { mm, page } from './sheet.mjs';

/** One sticker, in millimetres of the sheet; `draw` works from the corner of the cut. */
function sticker([x, y, width, height], ground, draw, step = 2, steps = 2) {
  const over = 2;
  const at = (more) =>
    stepped(
      mm(x - more),
      mm(y - more),
      mm(width + 2 * more),
      mm(height + 2 * more),
      mm(step),
      steps,
    );
  const knife = `<path fill="none" stroke="${HEX.weld}" stroke-width="${mm(0.25)}" d="${at(0)}"/>`;
  return `${path(ground, at(over))}<g transform="translate(${mm(x)} ${mm(y)})">${draw(mm(width), mm(height))}</g>${knife}`;
}

export const stickers = (format) =>
  page(format, '#FFFFFF', () =>
    [
      sticker([12, 29, 88, 88], HEX.red, only(HEX.paper, 0.66), 11, 3),
      sticker([110, 29, 88, 42], HEX.night, centred('on-dark', 'horizontal', 0.34)),
      sticker([110, 79, 88, 38], HEX.paper, words(SLOGAN, THEMES.paper)),
      sticker([12, 127, 58, 72], HEX.paper, centred('on-light', 'stacked', 0.5)),
      sticker([80, 127, 118, 32], HEX.paper, broken),
      sticker([80, 167, 118, 32], HEX.night, typed),
      sticker([12, 209, 58, 58], HEX.night, only(HEX.red, 0.7), 7, 3),
      sticker([80, 209, 58, 58], HEX.paper, only(HEX.red, 0.7), 7, 3),
      sticker([148, 209, 50, 25], HEX.red, centred('white', 'horizontal', 0.36)),
      sticker([148, 242, 50, 25], HEX.paper, centred('on-light', 'horizontal', 0.36)),
    ].join(''),
  );
