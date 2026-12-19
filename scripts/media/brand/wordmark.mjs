// The name, set in Space Grotesk Bold (SIL Open Font Licence 1.1) and turned
// into outlines, so no SVG depends on a font being installed.
import { readFileSync } from 'node:fs';
import opentype from 'opentype.js';
import { fontFile } from '../fonts.mjs';

function loadFont() {
  const bytes = readFileSync(fontFile('space-grotesk', 700));
  return opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

/**
 * Outlines of `text` at `size` units with the baseline at y = 0. `left` and
 * `width` are the drawn box: glyphs start a little after their origin.
 */
export function outline(text, size) {
  const path = loadFont().getPath(text, 0, 0, size, { kerning: true });
  const box = path.getBoundingBox();
  return {
    d: path.toPathData(2),
    left: box.x1,
    width: box.x2 - box.x1,
    top: box.y1,
    bottom: box.y2,
  };
}
