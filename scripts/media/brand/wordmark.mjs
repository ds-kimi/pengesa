// The name, set in Space Grotesk (SIL Open Font Licence 1.1) and turned
// into outlines, so no SVG depends on a font being installed.
import { readFileSync } from 'node:fs';
import opentype from 'opentype.js';
import { fontFile } from '../fonts.mjs';

const loaded = new Map();

/** A face, read once: a picture asks for the same one hundreds of times. */
export function loadFont(weight, pkg = 'space-grotesk') {
  const file = fontFile(pkg, weight);
  if (!loaded.has(file)) {
    const { buffer, byteOffset, byteLength } = readFileSync(file);
    loaded.set(file, opentype.parse(buffer.slice(byteOffset, byteOffset + byteLength)));
  }
  return loaded.get(file);
}

/**
 * Outlines of `text` at `size` units with the baseline at y = 0. `left` and
 * `width` are the drawn box: glyphs start a little after their origin.
 */
export function outline(text, size, weight = 700) {
  const path = loadFont(weight).getPath(text, 0, 0, size, { kerning: true });
  const box = path.getBoundingBox();
  return {
    d: path.toPathData(2),
    left: box.x1,
    width: box.x2 - box.x1,
    top: box.y1,
    bottom: box.y2,
  };
}

/** An outline as a path with its origin at x, y. */
export const glyphs = (text, fill, x, y) =>
  `<path fill="${fill}" transform="translate(${x} ${y})" d="${text.d}"/>`;
