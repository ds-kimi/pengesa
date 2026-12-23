// The drawing that shows how much room a logo needs: one quarter of the
// mark on every side, measured with the mark itself.

import { svg } from '../svg.mjs';
import { COLOURS, GRID } from '../tokens/data.mjs';
import { COLOURWAYS } from './colours.mjs';
import { FORMS } from './forms.mjs';

const MARK = 84;

export function clearSpaceSvg() {
  const logo = FORMS.horizontal(COLOURWAYS['on-light']);
  const room = (MARK * GRID.clear) / GRID.mark;
  const width = logo.width + 2 * room;
  const height = logo.height + 2 * room;
  const { paper, threadTint, thread } = COLOURS;
  const corners = [
    [0, 0],
    [width - room, 0],
    [0, height - room],
    [width - room, height - room],
  ].map(([x, y]) => `<path fill="${thread.hex}" d="M${x} ${y}h${room}v${room}h${-room}z"/>`);
  return svg(
    width,
    height,
    `<path fill="${threadTint.hex}" d="M0 0h${width}v${height}H0z"/><path fill="${paper.hex}" d="M${room} ${room}h${logo.width}v${logo.height}h${-logo.width}z"/>${corners.join('')}<g transform="translate(${room} ${room})">${logo.body}</g>`,
  );
}
