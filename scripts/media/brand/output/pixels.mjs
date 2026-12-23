// Reads the PNG a browser gives: 8 bits a channel, RGB or RGBA, not interlaced.
import { inflateSync } from 'node:zlib';

function chunks(png) {
  const found = { IDAT: [] };
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    const data = png.subarray(at + 8, at + 8 + length);
    if (type === 'IDAT') found.IDAT.push(data);
    else found[type] = data;
    at += length + 12;
  }
  return found;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

/** Undoes the filter of one row in place; `up` is the row above, already undone. */
function unfilter(filter, row, up, step) {
  if (filter === 0) return;
  for (let i = 0; i < row.length; i++) {
    const a = i >= step ? row[i - step] : 0;
    const c = i >= step ? up[i - step] : 0;
    if (filter === 1) row[i] += a;
    else if (filter === 2) row[i] += up[i];
    else if (filter === 3) row[i] += (a + up[i]) >> 1;
    else row[i] += paeth(a, up[i], c);
  }
}

/** `{ width, height, step, data }`, with `step` bytes for each pixel of `data`. */
export function readPng(png) {
  const { IHDR, IDAT } = chunks(png);
  const [width, height] = [IHDR.readUInt32BE(0), IHDR.readUInt32BE(4)];
  const step = IHDR[9] === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(IDAT));
  const line = width * step;
  const data = Buffer.alloc(line * height);
  let up = Buffer.alloc(line);
  for (let y = 0; y < height; y++) {
    const row = data.subarray(y * line, (y + 1) * line);
    raw.copy(row, 0, y * (line + 1) + 1, (y + 1) * (line + 1));
    unfilter(raw[y * (line + 1)], row, up, step);
    up = row;
  }
  return { width, height, step, data };
}
