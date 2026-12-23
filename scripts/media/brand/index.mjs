// Writes brand/ from the list of formats.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { DRAWINGS } from './drawings.mjs';
import { FORMATS } from './formats/index.mjs';
import { withImages } from './guide/images.mjs';
import { icoFromPngs } from './output/ico.mjs';
import { unsignPdf } from './output/pdf.mjs';
import { shrinkPng } from './output/png.mjs';

/** An SVG alone on a page, as large as the page; a drawing in HTML stays as it is. */
function asPage(drawing) {
  if (!drawing.startsWith('<svg')) return drawing;
  const fill = drawing.replace(/width="[\d.]+" height="[\d.]+"/, 'width="100%" height="100%"');
  return `<!doctype html><title>pengesa</title><style>*{margin:0}svg{display:block}html,body{height:100%;overflow:hidden}</style>${fill}`;
}

async function ico(browser, page, { sizes }) {
  const images = [];
  for (const size of sizes) {
    images.push({ size, png: await browser.render(page, size, size, { transparent: true }) });
  }
  return icoFromPngs(images);
}

const WRITERS = new Map([
  ['.png', async (browser, page, f) => shrinkPng(await browser.render(page, f.width, f.height, f))],
  ['.pdf', async (browser, page, f) => unsignPdf(await browser.pdf(page, f.width, f.height, f))],
  ['.ico', ico],
]);

async function build(browser, dir, format) {
  const drawing = DRAWINGS.get(format.draw)(format);
  const write = WRITERS.get(extname(format.file));
  const data = write ? await write(browser, asPage(withImages(drawing)), format) : drawing;
  const path = join(dir, format.file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}

/** Pages drawn at the same time. More would hold too many large images in memory. */
const AT_ONCE = 4;

/**
 * Builds the files of the kit whose name starts with `only` into `dir`, all
 * of them by default, and returns their names.
 */
export async function buildBrand(browser, dir, only = '') {
  const wanted = FORMATS.filter((format) => format.file.startsWith(only));
  const waiting = wanted.values();
  const worker = async () => {
    for (const format of waiting) await build(browser, dir, format);
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return wanted.map((format) => format.file);
}
