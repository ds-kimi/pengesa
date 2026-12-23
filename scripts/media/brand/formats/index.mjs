// Every file of brand/ but its README. A format is one line: `file` says
// where and, by its ending, how it is written; `draw` names a drawing of
// ../drawings.mjs, which reads the rest. tests/brand.test.ts compares this
// list with the folder.
import { brandSvgs } from '../svg.mjs';
import { ICON_FORMATS } from './icons.mjs';
import { LOGO_FORMATS } from './logos.mjs';

const mark = { draw: 'logo', form: 'mark', colours: 'red', transparent: true };

/** The names the kit had before it had folders. Links to them are out in the world. */
const FIRST_FORMATS = [
  ...Object.keys(brandSvgs()).map((file) => ({ file, draw: 'firstVector' })),
  { ...mark, file: 'favicon.ico', width: 48, height: 48, sizes: [16, 32, 48] },
  { ...mark, file: 'mark-512.png', width: 512, height: 512 },
  { file: 'avatar-512.png', draw: 'avatar', width: 512, height: 512 },
  { file: 'social-preview.png', draw: 'socialPreview', width: 1280, height: 640 },
];

export const FORMATS = [
  { file: 'tokens.json', draw: 'tokensJson' },
  { file: 'tokens.css', draw: 'tokensCss' },
  ...FIRST_FORMATS,
  ...LOGO_FORMATS,
  ...ICON_FORMATS,
];
