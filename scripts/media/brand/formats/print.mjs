// 08-print. A page is the cut size and 3 mm of bleed on every side. The PDF is
// RGB: a browser writes no other. The PNG is to look at, not to print.
import { BLEED, mm } from '../print/sheet.mjs';

const SHEETS = {
  'business-card-front': { size: [85, 55], draw: 'cardFront', preview: 1050 },
  'business-card-back': { size: [85, 55], draw: 'cardBack', preview: 1050 },
  'poster-a3': { size: [297, 420], draw: 'poster', preview: 1600 },
  'stickers-a4': { size: [210, 297], draw: 'stickers', preview: 1600 },
};

export const PRINT = Object.entries(SHEETS).flatMap(([name, { size, draw, preview }]) => {
  const [width, height] = size.map((side) => mm(side + 2 * BLEED));
  const file = `08-print/${name}`;
  return [
    { file: `${file}.svg`, draw, width, height },
    { file: `${file}.pdf`, draw, width, height },
    {
      file: `${file}.png`,
      draw,
      width: preview,
      height: Math.round((preview * height) / width),
      page: { width, height },
    },
  ];
});
