// A3, to be read from across a room: the wall, the door, four words of sense.
import { LINES, SLOGAN } from '../../copy.mjs';
import { HEX } from '../drawing/colours.mjs';
import { line } from '../drawing/face.mjs';
import { arch, path } from '../drawing/stairs.mjs';
import { lines, typeset } from '../drawing/typeset.mjs';
import { logo } from '../surfaces/parts.mjs';
import { mm, page } from './sheet.mjs';

/** Half of the mark, as a building that stands on `foot` and is wider than the page. */
function building(cx, foot, step) {
  const tiers = Array.from({ length: 10 }, (_, i) => {
    const wide = step * (2 * (10 - i) + 1);
    return `M${cx - wide / 2} ${foot - (i + 1) * step}h${wide}v${step + 1}h${-wide}z`;
  });
  return path(HEX.red, tiers.join('')) + path(HEX.weld, arch(cx, foot, step * 2.2, step * 4.4));
}

export const poster = (format) =>
  page(format, HEX.night, ({ width, height, bleed }) => {
    const x = mm(22);
    const foot = height * 0.6;
    const name = typeset(LINES.name.text, { width: width - 2 * x, height: mm(80), max: mm(31) });
    const mark = logo('horizontal', 'on-dark', mm(17));
    return [
      path(
        HEX.nightDeep,
        `M${-bleed} ${foot}h${width + 2 * bleed}v${height - foot + bleed}H${-bleed}z`,
      ),
      building(width / 2, foot, mm(21)),
      lines(name, { x, y: foot + mm(20), fill: HEX.paper }),
      line(SLOGAN, { x, y: height - mm(46), size: mm(8.6), fill: HEX.nightMuted, face: 'text' }),
      mark.draw(x, height - mm(34)),
      line('npx pengesa init', {
        x: width - x,
        y: height - mm(22.5),
        size: mm(6.6),
        fill: HEX.paper,
        face: 'code',
        anchor: 1,
      }),
    ].join('');
  });
