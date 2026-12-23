// Every file of brand/ but its README. A format is one line: `file` says
// where and, by its ending, how it is written; `draw` names a drawing of
// ../drawings.mjs, which reads the rest. tests/brand.test.ts compares this
// list with the folder.
import { SHEETS } from '../guide/count.mjs';
import { brandSvgs } from '../svg.mjs';
import { ICON_FORMATS } from './icons.mjs';
import { LARGE } from './large.mjs';
import { LOGO_FORMATS } from './logos.mjs';
import { PRINT } from './print.mjs';
import { AD_FORMATS } from './surfaces/ads.mjs';
import { SOCIAL } from './surfaces/social.mjs';

const mark = { draw: 'logo', form: 'mark', colours: 'red', transparent: true };

const SOCIAL_PREVIEW = SOCIAL.find(({ file }) => file.endsWith('github/social-preview'));

/** The names the kit had before it had folders. Links to them are out in the world. */
const FIRST_FORMATS = [
  ...Object.keys(brandSvgs()).map((file) => ({ file, draw: 'firstVector' })),
  { ...mark, file: 'favicon.ico', width: 48, height: 48, sizes: [16, 32, 48] },
  { ...mark, file: 'mark-512.png', width: 512, height: 512 },
  { file: 'avatar-512.png', draw: 'avatar', width: 512, height: 512 },
  { ...SOCIAL_PREVIEW, file: 'social-preview.png' },
];

/** The list of a surface gives one name: the SVG to change it, the PNG to post it. */
const both = (format) =>
  ['svg', 'png'].map((end) => ({ ...format, file: `${format.file}.${end}` }));

const SHEET = { draw: 'guide', width: 1600, height: 1000 };

const GUIDE = [
  { ...SHEET, file: 'guidelines.html' },
  { ...SHEET, file: 'guidelines.pdf', pages: SHEETS },
  { ...SHEET, file: 'guidelines.png', height: SHEET.height * SHEETS },
];

export const FORMATS = [
  { file: 'tokens.json', draw: 'tokensJson' },
  { file: 'tokens.css', draw: 'tokensCss' },
  ...FIRST_FORMATS,
  ...LOGO_FORMATS,
  ...ICON_FORMATS,
  ...[...SOCIAL, ...AD_FORMATS, ...LARGE].flatMap(both),
  ...PRINT,
  ...GUIDE,
];
