// Writes a PNG again with a palette, which makes flat images about four
// times smaller than what a browser gives, and with no chunk but the needed.
import { crc32, deflateSync } from 'node:zlib';
import { palette } from './palette.mjs';
import { readPng } from './pixels.mjs';

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

function rgba({ step, data }) {
  const pixels = new Uint32Array(data.length / step);
  for (let i = 0, at = 0; i < pixels.length; i++, at += step) {
    const alpha = step === 4 ? data[at + 3] : 255;
    pixels[i] = ((data[at] << 24) | (data[at + 1] << 16) | (data[at + 2] << 8) | alpha) >>> 0;
  }
  return pixels;
}

function rows(width, height, pixels, index) {
  const raw = Buffer.alloc((width + 1) * height);
  let last = pixels[0];
  let place = index.get(last);
  for (let i = 0; i < pixels.length; i++) {
    if (pixels[i] !== last) {
      last = pixels[i];
      place = index.get(last);
    }
    raw[i + Math.floor(i / width) + 1] = place;
  }
  return raw;
}

/** The smaller of the two: the image with a palette, or the one that came in. */
export function shrinkPng(png) {
  const image = readPng(png);
  const { width, height } = image;
  const pixels = rgba(image);
  const chosen = palette(pixels);
  if (!chosen) return png;
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 3, 0, 0, 0], 8);
  const out = Buffer.concat([
    png.subarray(0, 8),
    chunk('IHDR', head),
    chunk(
      'PLTE',
      Buffer.from(chosen.colours.flatMap((c) => [c >>> 24, (c >>> 16) & 255, (c >>> 8) & 255])),
    ),
    chunk('tRNS', Buffer.from(chosen.colours.map((c) => c & 255))),
    chunk(
      'IDAT',
      deflateSync(rows(width, height, pixels, chosen.index), { level: 9, memLevel: 9 }),
    ),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return out.length < png.length ? out : png;
}
