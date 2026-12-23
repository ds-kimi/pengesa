// A logo as SVG text, and the vectors at the root of brand/ under the names
// they have always had: the README, npm, the site and tests/media.test.ts
// read them there.
import { COLOURWAYS } from './logos/colours.mjs';
import { FORMS } from './logos/forms.mjs';

/** The title names the image for screen readers wherever the file is used on its own. */
export const svg = (width, height, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img"><title>pengesa</title>${body}</svg>\n`;

/** One form of the logo in one of its colours. */
export function logoSvg(form, colours) {
  const { width, height, body } = FORMS[form](COLOURWAYS[colours]);
  return svg(width, height, body);
}

const FIRST_NAMES = {
  'mark.svg': ['mark', 'red'],
  'mark-black.svg': ['mark', 'black'],
  'mark-white.svg': ['mark', 'white'],
  'wordmark-on-light.svg': ['wordmark', 'on-light'],
  'wordmark-on-dark.svg': ['wordmark', 'on-dark'],
  'lockup-on-light.svg': ['horizontal', 'on-light'],
  'lockup-on-dark.svg': ['horizontal', 'on-dark'],
  'lockup-black.svg': ['horizontal', 'black'],
  'lockup-white.svg': ['horizontal', 'white'],
  'favicon.svg': ['mark', 'red'],
};

/** File name to SVG text, for every vector at the root of brand/. */
export function brandSvgs() {
  return Object.fromEntries(
    Object.entries(FIRST_NAMES).map(([file, [form, colours]]) => [file, logoSvg(form, colours)]),
  );
}
