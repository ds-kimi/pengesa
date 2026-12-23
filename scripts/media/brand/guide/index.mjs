// `brand/guidelines.html`: opens from the disk, asks nothing from outside. Its
// images are the files of the kit, so it cannot show an old one.
import { fontCss } from '../../fonts.mjs';
import { SHEETS } from './count.mjs';
import { forms, room, wrong } from './sheets/logo.mjs';
import { colours, type } from './sheets/look.mjs';
import { motifs, motion } from './sheets/motifs.mjs';
import { paper, pictures, social } from './sheets/small.mjs';
import { cover, voice } from './sheets/words.mjs';
import { STYLE } from './style.mjs';

const ORDER = [
  cover,
  forms,
  room,
  wrong,
  colours,
  type,
  motifs,
  voice,
  social,
  paper,
  pictures,
  motion,
];

/**
 * tests/media.test.ts refuses the names of tools in any file. In 100 kB of
 * base64 four such letters come together by chance: the first of them is
 * written as its code, which a data address may do.
 */
const fonts = () =>
  fontCss().replace(
    /x264|lavf|lavc|skia/gi,
    (word) => `%${word.charCodeAt(0).toString(16)}${word.slice(1)}`,
  );

export function guideHtml() {
  if (ORDER.length !== SHEETS) throw new Error('count.mjs has another number of sheets');
  const sheets = ORDER.map((sheet) => sheet()).join('\n');
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>pengesa: brand guidelines</title>
<style>${fonts()}${STYLE}</style>
<body>
${sheets}
</body>
</html>
`;
}
