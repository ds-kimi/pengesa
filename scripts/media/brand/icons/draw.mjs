// Icons: the mark on a ground, at the share of the square each system asks for.
import { markPath } from '../mark.mjs';
import { svg } from '../svg.mjs';

const SIDE = 512;

/** Corner of the icon as a share of its side, close to the one phones draw. */
const CORNER = 0.225;

/**
 * `share` is how much of the side the mark takes. No `ground` means a
 * transparent one; `rounded` is for places that do not cut the corners.
 */
export function iconSvg({ ground, mark, share, rounded = false }) {
  const size = SIDE * share;
  const at = (SIDE - size) / 2;
  const corner = rounded ? ` rx="${SIDE * CORNER}"` : '';
  const back = ground ? `<rect width="${SIDE}" height="${SIDE}"${corner} fill="${ground}"/>` : '';
  return svg(SIDE, SIDE, `${back}${markPath(mark, at, at, size)}`);
}

/** Farthest point of the mark from its middle, as a share of its box: what a round crop must hold. */
export const MARK_REACH = Math.hypot(30, 4) / 64;
