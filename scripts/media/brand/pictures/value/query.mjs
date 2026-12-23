// The same query twice. Above, what a visitor typed is one value. Below, it
// closed the quote, and each piece does something of its own.
import { HEX } from '../../drawing/colours.mjs';
import { CAPITAL, line, widthOf } from '../../drawing/face.mjs';
import { path, stepped } from '../../drawing/stairs.mjs';
import { svg } from '../../svg.mjs';

const START = ['SELECT * FROM users', "WHERE name = '"];

/** Words of a query from x on, the ones of the visitor on their own ground. */
function words(parts, { x, y, size, step }) {
  const drawn = [];
  let at = x;
  for (const { text, ground } of parts) {
    const pad = ground ? 3.4 * step : 0;
    const wide = widthOf(text, size, 'code') + 2 * pad;
    if (ground) {
      const tall = 9 * step;
      const middle = y - (CAPITAL * size) / 2;
      drawn.push(path(ground, stepped(at, middle - tall / 2, wide, tall, step, 3)));
    }
    const fill = ground ? HEX.paper : HEX.nightMuted;
    drawn.push(line(text, { x: at + pad, y, size, fill, face: ground ? 'codeBold' : 'code' }));
    at += wide + (ground ? step : 0);
  }
  return drawn.join('');
}

export function query({ width, height }) {
  const size = width / 24;
  const step = size / 5;
  const x = width * 0.075;
  const row = (y, parts) =>
    words([{ text: START[0] }], { x, y, size, step }) +
    words([{ text: START[1] }, ...parts, { text: "'" }], { x, y: y + size * 1.95, size, step });
  const one = [{ text: 'Ann', ground: HEX.thread }];
  const many = ["'", 'OR 1=1', '--'].map((text) => ({ text, ground: HEX.red }));
  return svg(
    width,
    height,
    [
      path(HEX.night, `M0 0h${width}v${height}H0z`),
      path(HEX.nightDeep, `M0 ${height / 2}h${width}v${height / 2}H0z`),
      row(height * 0.2 + size * 0.35, one),
      row(height * 0.7 + size * 0.35, many),
    ].join(''),
  );
}
