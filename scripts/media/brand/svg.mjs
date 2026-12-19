// Every vector file in brand/, as SVG text. Text is outlined (wordmark.mjs).
import { INK, markPath, PAPER, RED } from './mark.mjs';
import { outline } from './wordmark.mjs';

// The title names the image for screen readers wherever the file is used on its own.
const svg = (width, height, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img"><title>pengesa</title>${body}</svg>\n`;

// The x-height of the name sits on the middle of the mark: at 72 units the
// letters run from 0.51 x size above the baseline to 0.2 x size below.
const NAME_SIZE = 72;
// The mark is drawn larger than the x-height so it is not lost next to the
// letters; 84 units lines its steps up with the top and foot of the name.
const MARK_SIZE = 84;
const GAP = 16;

function wordmarkSvg(fill) {
  const name = outline('pengesa', NAME_SIZE);
  const height = Math.ceil(name.bottom - name.top);
  const body = `<path fill="${fill}" transform="translate(${-name.left} ${-name.top})" d="${name.d}"/>`;
  return svg(Math.ceil(name.width), height, body);
}

function lockupSvg(markFill, nameFill) {
  const name = outline('pengesa', NAME_SIZE);
  const baseline = MARK_SIZE / 2 + 0.255 * NAME_SIZE;
  const x = MARK_SIZE + GAP - name.left;
  const height = Math.max(MARK_SIZE, Math.ceil(baseline + name.bottom));
  const body = `${markPath(markFill, 0, 0, MARK_SIZE)}<path fill="${nameFill}" transform="translate(${x} ${baseline})" d="${name.d}"/>`;
  return svg(Math.ceil(MARK_SIZE + GAP + name.width), height, body);
}

/** File name to SVG text, for every vector in brand/. */
export function brandSvgs() {
  return {
    'mark.svg': svg(64, 64, markPath(RED)),
    'mark-black.svg': svg(64, 64, markPath(INK)),
    'mark-white.svg': svg(64, 64, markPath('#FFFFFF')),
    'wordmark-on-light.svg': wordmarkSvg(INK),
    'wordmark-on-dark.svg': wordmarkSvg(PAPER),
    'lockup-on-light.svg': lockupSvg(RED, INK),
    'lockup-on-dark.svg': lockupSvg(RED, PAPER),
    'lockup-black.svg': lockupSvg(INK, INK),
    'lockup-white.svg': lockupSvg('#FFFFFF', '#FFFFFF'),
    'favicon.svg': svg(64, 64, markPath(RED)),
  };
}
