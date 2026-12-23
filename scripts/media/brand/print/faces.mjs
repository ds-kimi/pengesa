// What is on a sticker: each takes the size of the cut and draws in it.
import { HEX } from '../drawing/colours.mjs';
import { lines, typeset } from '../drawing/typeset.mjs';
import { value } from '../drawing/value.mjs';
import { markPath } from '../mark.mjs';
import { command, logo } from '../surfaces/parts.mjs';
import { THEMES } from '../surfaces/themes.mjs';
import { mm } from './sheet.mjs';

export const centred = (colours, form, tall) => (width, height) => {
  const mark = logo(form, colours, height * tall);
  return mark.draw((width - mark.width) / 2, (height * (1 - tall)) / 2);
};

export const only = (colour, share) => (width, height) => {
  const size = Math.min(width, height) * share;
  return markPath(colour, (width - size) / 2, (height - size) / 2, size);
};

export const words = (text, theme) => (width, height) => {
  const set = typeset(text, { width: width - mm(12), height: height - mm(8), max: mm(9) });
  return lines(set, { x: width / 2, y: (height - set.height) / 2, fill: theme.text, anchor: 0.5 });
};

export function typed(width, height) {
  const chip = command('npx pengesa init', mm(6.4), { ...THEMES.night, chip: HEX.nightDeep });
  return chip.draw((width - chip.width) / 2, (height - chip.height) / 2);
}

export const broken = (width, height) =>
  value({
    x: mm(7),
    y: height / 2 - mm(4.2),
    width: width - mm(14),
    step: mm(1.2),
    theme: THEMES.paper,
  });
