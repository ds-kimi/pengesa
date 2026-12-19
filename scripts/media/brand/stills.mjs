// HTML for the raster images of brand/: the social preview and the avatar.
// They are drawn in the browser so the font renders the way it does on a page.
import { FRAMEWORKS, ONE_SENTENCE, SLOGAN } from '../copy.mjs';
import { INK, markPath, PAPER, RED } from './mark.mjs';

const page = (fonts, body, style) =>
  `<!doctype html><style>${fonts}*{margin:0;box-sizing:border-box}body{font-family:Grotesk;${style}}</style>${body}`;

/** 1280x640, the size GitHub asks for; the important part stays clear of the edges it crops. */
export function socialHtml(fonts, lockup) {
  const pattern = `<svg viewBox="0 0 64 64" width="380" height="380" style="position:absolute;right:-60px;top:130px;opacity:.16">${markPath(RED)}</svg>`;
  const body = `${pattern}<main style="position:absolute;left:96px;top:96px;width:900px">
<div style="height:84px">${lockup.replace(/width="\d+" height="\d+"/, 'height="84"')}</div>
<h1 style="font-size:68px;line-height:1.05;margin-top:64px;font-weight:700;letter-spacing:-1px">${SLOGAN}</h1>
<p style="font-size:28px;line-height:1.35;margin-top:28px;color:#C9C9C4;max-width:860px">${ONE_SENTENCE}</p>
<p style="font-size:24px;margin-top:40px;color:#EE6A6F;font-weight:700">${FRAMEWORKS.join(' · ')} · Apache-2.0</p></main>`;
  return page(
    fonts,
    body,
    `background:${INK};color:${PAPER};width:1280px;height:640px;position:relative;overflow:hidden`,
  );
}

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
