// Inside, at night, looking at the open gate: the light on the floor is as
// wide as what the door lets in, and one value is on its way through.
import { HEX } from '../../drawing/colours.mjs';
import { arch, lozenge, path } from '../../drawing/stairs.mjs';
import { svg } from '../../svg.mjs';

/** A wall built of lozenges, drawn by its joints. */
function wall(width, foot, step) {
  const size = 3;
  const across = step * 16;
  const down = step * 8;
  const d = [];
  for (let row = 0; row * down < foot + down; row++) {
    for (let x = (row % 2) * (across / 2); x < width + across; x += across) {
      d.push(lozenge(x, foot - row * down, step * 0.94, size, across / 2 - step));
    }
  }
  return path(HEX.nightLine, d.join(''), ' opacity=".55"');
}

export function threshold({ width, height }) {
  const cx = width * 0.5;
  const foot = Math.round(height * 0.7);
  const step = Math.min(width, height) / 72;
  const door = [step * 19, step * 41];
  const half = door[0] / 2;
  const spread = (height - foot) * 1.05;
  return svg(
    width,
    height,
    [
      path(HEX.night, `M0 0h${width}v${height}H0z`),
      wall(width, foot, step),
      path(HEX.nightDeep, `M0 ${foot}h${width}v${height - foot}H0z`),
      path(HEX.night, arch(cx, foot, door[0] + 6 * step, door[1] + 3 * step)),
      path(HEX.red, arch(cx, foot, door[0] + 4 * step, door[1] + 2 * step)),
      path(HEX.weld, arch(cx, foot, ...door)),
      path(
        HEX.weld,
        `M${cx - half} ${foot}h${door[0]}L${cx + half + spread} ${height}H${cx - half - spread}z`,
      ),
      path(HEX.thread, lozenge(cx, foot - step * 3.5, step, 3, step * 5)),
    ].join(''),
  );
}
