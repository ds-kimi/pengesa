// What each `draw` of the list of formats stands for: from a format to the
// text of a file, SVG or HTML.
import { fontCss } from '../fonts.mjs';
import { iconSvg } from './icons/draw.mjs';
import { clearSpaceSvg } from './logos/space.mjs';
import { avatarHtml, socialHtml } from './stills.mjs';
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
  ['socialPreview', () => socialHtml(fontCss(), logoSvg('horizontal', 'on-dark'))],
]);
