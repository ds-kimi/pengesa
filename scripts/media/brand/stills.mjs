// HTML for the avatar at the root of brand/.
import { markPath, RED } from './mark.mjs';

const page = (fonts, body, style) =>
  `<!doctype html><style>${fonts}*{margin:0;box-sizing:border-box}body{font-family:Grotesk;${style}}</style>${body}`;

/** Square avatar for npm and GitHub, which show it in a circle: the mark keeps a wide margin. */
export function avatarHtml(fonts, size) {
  const mark = size * 0.58;
  const svg = `<svg viewBox="0 0 64 64" width="${mark}" height="${mark}">${markPath('#FFFFFF')}</svg>`;
  return page(
    fonts,
    svg,
    `background:${RED};width:${size}px;height:${size}px;display:grid;place-items:center`,
  );
}
