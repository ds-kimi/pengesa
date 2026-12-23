// A card for the project, not for a person: 85x55 mm, the size of a bank card.
import { SLOGAN } from '../../copy.mjs';
import { cloth } from '../drawing/cloth/piece.mjs';
import { HEX } from '../drawing/colours.mjs';
import { line } from '../drawing/face.mjs';
import { lines, typeset } from '../drawing/typeset.mjs';
import { command, logo } from '../surfaces/parts.mjs';
import { THEMES } from '../surfaces/themes.mjs';
import { mm, page } from './sheet.mjs';

export const cardFront = (format) =>
  page(format, HEX.night, ({ width, height, bleed }) => {
    const mark = logo('horizontal', 'on-dark', mm(11));
    const cell = mm(0.5);
    const top = height - 22 * cell;
    return [
      cloth({
        x: -bleed,
        y: top,
        width: width + 2 * bleed,
        height: 22 * cell + bleed,
        cell,
        side: 'top',
      }),
      mark.draw(mm(7), (top - mm(11)) / 2),
    ].join('');
  });

export const cardBack = (format) =>
  page(format, HEX.paper, ({ width, height }) => {
    const x = mm(7);
    const set = typeset(SLOGAN, { width: width - 2 * x, height: mm(20), max: mm(6.4) });
    const typed = command('npx pengesa init', mm(2.9), THEMES.paper);
    return [
      lines(set, { x, y: mm(7), fill: HEX.ink }),
      typed.draw(x, mm(7) + set.height + mm(4)),
      line('github.com/ds-kimi/pengesa', {
        x,
        y: height - mm(7),
        size: mm(2.9),
        fill: HEX.muted,
        face: 'code',
      }),
    ].join('');
  });
