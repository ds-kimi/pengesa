// The logo at a size, and a command on its own ground.
import { CAPITAL, line, widthOf } from '../drawing/face.mjs';
import { path, stepped } from '../drawing/stairs.mjs';
import { COLOURWAYS } from '../logos/colours.mjs';
import { FORMS } from '../logos/forms.mjs';

/** A form of the logo `height` tall: `{ width, draw(x, y) }`. */
export function logo(form, colours, height) {
  const drawn = FORMS[form](COLOURWAYS[colours]);
  const scale = height / drawn.height;
  return {
    width: drawn.width * scale,
    draw: (x, y) => `<g transform="translate(${x} ${y}) scale(${scale})">${drawn.body}</g>`,
  };
}

/** A command as something to type: `{ width, height, draw(x, y) }`. */
export function command(text, size, theme) {
  const pad = size * 0.95;
  const height = size * 2.1;
  const width = widthOf(text, size, 'codeBold') + 2 * pad;
  const draw = (x, y) =>
    path(theme.chip, stepped(x, y, width, height, size * 0.14)) +
    line(text, {
      x: x + pad,
      y: y + height / 2 + (CAPITAL * size) / 2,
      size,
      fill: theme.chipText,
      face: 'codeBold',
    });
  return { width, height, draw };
}
