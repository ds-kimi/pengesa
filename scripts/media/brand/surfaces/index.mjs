// A banner, a post or an ad: from one line of the list of formats to an SVG.
import { path } from '../drawing/stairs.mjs';
import { svg } from '../svg.mjs';
import { beside } from './layouts/beside.mjs';
import { stack } from './layouts/stack.mjs';
import { strip } from './layouts/strip.mjs';
import { THEMES } from './themes.mjs';

/** The part of a format no platform covers or cuts; `safe` is [left, top, right, bottom]. */
export function safeBox({ width, height, safe }) {
  const edge = Math.min(width, height) * 0.075;
  const [left, top, right, bottom] = safe ?? [edge, edge, edge, edge];
  return { x: left, y: top, width: width - left - right, height: height - top - bottom };
}

function layoutOf({ width, height }) {
  if (height <= 100 && width / height > 4) return strip;
  return width / height > 1.25 ? beside : stack;
}

export function surface(format) {
  const { width, height } = format;
  const theme = THEMES[format.theme ?? 'night'];
  const back = path(theme.ground, `M0 0h${width}v${height}H0z`);
  return svg(width, height, back + layoutOf(format)(format, theme, safeBox(format)));
}
