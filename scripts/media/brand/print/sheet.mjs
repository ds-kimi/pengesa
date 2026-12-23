// Paper is measured in millimetres and drawn in CSS pixels, 96 to the inch,
// because that is what the browser makes a page of.
import { path } from '../drawing/stairs.mjs';
import { svg } from '../svg.mjs';

export const mm = (length) => (length * 96) / 25.4;

/** What a printer cuts off on every side. The ground must reach the end of it. */
export const BLEED = 3;

/**
 * A page with its bleed. `draw` gets the size of the cut page, in pixels,
 * and works from its corner.
 */
export function page({ width, height }, ground, draw) {
  const b = mm(BLEED);
  const inside = draw({ width: width - 2 * b, height: height - 2 * b, bleed: b });
  return svg(
    width,
    height,
    `${path(ground, `M0 0h${width}v${height}H0z`)}<g transform="translate(${b} ${b})">${inside}</g>`,
  );
}
