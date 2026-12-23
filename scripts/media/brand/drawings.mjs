// What each `draw` of the list of formats stands for: from a format to the
// text of a file, SVG or HTML.
import { fontCss } from '../fonts.mjs';
import { guideHtml } from './guide/index.mjs';
import { iconSvg } from './icons/draw.mjs';
import { clearSpaceSvg } from './logos/space.mjs';
import { PICTURES } from './pictures/index.mjs';
import { cardBack, cardFront } from './print/card.mjs';
import { poster } from './print/poster.mjs';
import { stickers } from './print/stickers.mjs';
import { avatarHtml } from './stills.mjs';
import { highlight } from './surfaces/highlight.mjs';
import { surface } from './surfaces/index.mjs';
import { slide } from './surfaces/slides.mjs';
import { brandSvgs, logoSvg } from './svg.mjs';
import { tokensCss, tokensJson } from './tokens/write.mjs';

export const DRAWINGS = new Map([
  ['tokensJson', tokensJson],
  ['tokensCss', tokensCss],
  ['firstVector', ({ file }) => brandSvgs()[file]],
  ['logo', ({ form, colours }) => logoSvg(form, colours)],
  ['clearSpace', clearSpaceSvg],
  ['icon', ({ icon }) => iconSvg(icon)],
  ['avatar', ({ width }) => avatarHtml(fontCss(), width)],
  ['surface', surface],
  ['highlight', highlight],
  ['guide', guideHtml],
  ['slide', slide],
  ...Object.entries(PICTURES),
  ...Object.entries({ cardFront, cardBack, poster, stickers }).map(([name, draw]) => [
    name,
    // A preview has the shape of the page, in other pixels.
    ({ width, height, page = { width, height } }) => draw(page),
  ]),
]);
