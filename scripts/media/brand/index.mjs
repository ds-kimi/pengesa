// Writes brand/: the vectors, the favicon, the avatar and the social preview.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fontCss } from '../fonts.mjs';
import { avatarHtml, socialHtml } from './stills.mjs';
import { brandSvgs } from './svg.mjs';

const fill = (svg) => svg.replace(/width="\d+" height="\d+"/, 'width="100%" height="100%"');
const onlySvg = (svg) => `<!doctype html><style>*{margin:0}</style>${fill(svg)}`;

/**
 * A .ico holding PNG images, which every current browser reads. Written by
 * hand: the format is a 6-byte header and a 16-byte entry per image.
 */
function icoFromPngs(images) {
  const header = Buffer.from([0, 0, 1, 0, images.length, 0]);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, png }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size, 0);
    entry.writeUInt8(size, 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...images.map((image) => image.png)]);
}

async function favicon(browser, svg) {
  const images = [];
  for (const size of [16, 32, 48]) {
    images.push({
      size,
      png: await browser.render(onlySvg(svg), size, size, { transparent: true }),
    });
  }
  return icoFromPngs(images);
}

/** Builds every brand file into `dir` and returns their names. */
export async function buildBrand(browser, dir) {
  mkdirSync(dir, { recursive: true });
  const svgs = brandSvgs();
  const fonts = fontCss();
  const files = {
    ...svgs,
    'favicon.ico': await favicon(browser, svgs['favicon.svg']),
    'mark-512.png': await browser.render(onlySvg(svgs['mark.svg']), 512, 512, {
      transparent: true,
    }),
    'avatar-512.png': await browser.render(avatarHtml(fonts, 512), 512, 512),
    'social-preview.png': await browser.render(
      socialHtml(fonts, svgs['lockup-on-dark.svg']),
      1280,
      640,
    ),
  };
  for (const [name, data] of Object.entries(files)) writeFileSync(join(dir, name), data);
  return Object.keys(files);
}
