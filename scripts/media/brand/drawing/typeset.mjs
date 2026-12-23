// Words wrapped, balanced and as large as a box allows, so that a layout can
// never put one outside its safe area.
import { CAPITAL, FACES, line, widthOf } from './face.mjs';

function wrap(text, size, face, width) {
  const lines = [];
  for (const word of text.split(' ')) {
    const longer = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && widthOf(longer, size, face) <= width) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

/** The same number of lines, as even as they can be: no word stays alone on the last one. */
function balance(text, size, face, width) {
  let best = wrap(text, size, face, width);
  for (let w = width * 0.98; w > width * 0.4; w -= width * 0.02) {
    const narrower = wrap(text, size, face, w);
    if (narrower.length > best.length) break;
    if (narrower.every((l) => widthOf(l, size, face) <= w)) best = narrower;
  }
  return best;
}

/**
 * The largest setting of `text` in a box, no larger than `max`:
 * `{ size, lines, leading, face, height }`. A setting up to a sixth smaller
 * is taken when it saves a line.
 */
export function typeset(text, { width, height, max, min = 9, face = 'bold' }) {
  const { leading } = FACES[face];
  let best;
  for (let size = max; size >= Math.max(min, (best?.size ?? 0) * 0.84); size *= 0.98) {
    const lines = wrap(text, size, face, width);
    if (lines.length * size * leading > height) continue;
    if (lines.some((l) => widthOf(l, size, face) > width)) continue;
    if (!best) best = { size, count: lines.length };
    else if (lines.length < best.count) {
      best = { size, count: lines.length };
      break;
    }
  }
  if (!best)
    throw new Error(`"${text}" does not fit in ${Math.round(width)}x${Math.round(height)}`);
  const lines = balance(text, best.size, face, width);
  return { size: best.size, lines, leading, face, height: lines.length * best.size * leading };
}

/** What `typeset` found, with its top at y. */
export function lines(set, { x, y, fill, anchor = 0 }) {
  const { size, leading, face } = set;
  const first = y + (leading * size) / 2 + (CAPITAL * size) / 2;
  return set.lines
    .map((text, i) => line(text, { x, y: first + i * size * leading, size, fill, face, anchor }))
    .join('');
}
