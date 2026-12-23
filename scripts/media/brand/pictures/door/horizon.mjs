// The mark as a building at night: the upper half stands on the horizon, the
// lower one is its reflection, and the gate is the only light.
import { HEX } from '../../drawing/colours.mjs';
import { arch, path } from '../../drawing/stairs.mjs';
import { svg } from '../../svg.mjs';

const TIERS = 9;

/** Stairs going up from the horizon, or down from it when `way` is 1. */
function tier(cx, horizon, step, i, way) {
  const width = step * (2 * (TIERS - i) + 1);
  const y = way < 0 ? horizon - (i + 1) * step : horizon + i * step;
  return { x: cx - width / 2, y, width };
}

const box = (x, y, w, h) =>
  `M${x.toFixed(1)} ${y.toFixed(1)}h${w.toFixed(1)}v${h.toFixed(1)}h${(-w).toFixed(1)}z`;

export function horizon({ width, height }) {
  const cx = width / 2;
  const ground = Math.round(height * 0.64);
  const step = Math.min(height * 0.056, width * 0.042);
  const rows = Array.from({ length: TIERS }, (_, i) => i);
  const wall = rows
    .map((i) => tier(cx, ground, step, i, -1))
    .map((t) => box(t.x, t.y, t.width, step + 0.5));
  // Water shows a wall in slices, thinner the farther they are from it.
  const water = rows.map((i) => {
    const t = tier(cx, ground, step, i, 1);
    return box(t.x, t.y + step * 0.08 * (i + 1), t.width, step * (0.86 - 0.085 * i));
  });
  const light = rows.map((i) => {
    const w = step * 2.4 * (1 + i * 0.16);
    return box(cx - w / 2, ground + step * (i + 0.08 * (i + 1)), w, step * (0.86 - 0.085 * i));
  });
  return svg(
    width,
    height,
    [
      path(HEX.night, `M0 0h${width}v${height}H0z`),
      path(HEX.nightDeep, `M0 ${ground}h${width}v${height - ground}H0z`),
      path(HEX.red, wall.join('')),
      path(HEX.nightLine, water.join('')),
      path(HEX.weld, light.join('')),
      path(HEX.weld, arch(cx, ground, step * 2.4, step * 4.6)),
    ].join(''),
  );
}
