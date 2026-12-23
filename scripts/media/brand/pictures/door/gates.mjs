// The four calls an attack needs, as four gates in one wall. Three values
// came in one piece. The fourth did not, and its gate is shut.
import { HEX } from '../../drawing/colours.mjs';
import { line } from '../../drawing/face.mjs';
import { arch, lozenge, path } from '../../drawing/stairs.mjs';
import { svg } from '../../svg.mjs';

const CALLS = ['query', 'command', 'file', 'connection'];
const SHUT = 1;

function gate(cx, foot, unit, open) {
  const [wide, tall] = [unit * 20, unit * 44];
  const frame = path(HEX.nightLine, arch(cx, foot, wide + 4 * unit, tall + 2 * unit));
  const door = path(open ? HEX.weld : HEX.nightDeep, arch(cx, foot, wide, tall));
  if (open)
    return frame + door + path(HEX.thread, lozenge(cx, foot - 3.5 * unit, unit, 3, 6 * unit));
  const pieces = [
    [-11, 3.5, 2],
    [0, 7, 5],
    [12, 4, 0],
  ].map(([x, y, body]) => lozenge(cx + x * unit, foot + y * unit, unit, 3, body * unit));
  return frame + door + path(HEX.red, pieces.join(''));
}

export function gates({ width, height }) {
  const unit = Math.min(width / 160, height / 84);
  const foot = Math.round(height * 0.68);
  const apart = unit * 36;
  const at = (i) => width / 2 + (i - 1.5) * apart;
  const size = unit * 4.2;
  return svg(
    width,
    height,
    [
      path(HEX.night, `M0 0h${width}v${height}H0z`),
      path(HEX.nightDeep, `M0 ${foot}h${width}v${height - foot}H0z`),
      ...CALLS.map((_, i) => gate(at(i), foot, unit, i !== SHUT)),
      ...CALLS.map((name, i) =>
        line(name, {
          x: at(i),
          y: foot + unit * 17,
          size,
          fill: HEX.nightMuted,
          face: 'code',
          anchor: 0.5,
        }),
      ),
    ].join(''),
  );
}
