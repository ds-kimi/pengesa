// The mark and the palette. The mark is a stepped lozenge from Albanian
// kilim weaving, drawn on a 64-unit grid so every edge lands on a pixel at
// 32 and 64 px, with an arched gate through the middle: a woven motif
// that also reads as a wall with a door in it. Pengesa means "the barrier".
import { COLOURS } from './tokens/data.mjs';

/** Flag red, kept dark enough for white text on it (contrast 5.9:1; 3.1:1 against the ink, enough for a shape but not for text). */
export const RED = COLOURS.red.hex;
export const INK = COLOURS.ink.hex;
export const PAPER = COLOURS.paper.hex;

const STEPS = 'M26 4h12v8h8v8h8v8h8v8h-8v8h-8v8h-8v8H26v-8h-8v-8h-8v-8H2v-8h8v-8h8v-8h8z';
const GATE = 'M28 46V25a4 4 0 0 1 8 0v21z';

/** Path data of the mark in a 64x64 box; the gate is a hole (evenodd). */
export const MARK_D = `${STEPS}${GATE}`;

/** The mark as an SVG `<path>` placed at x, y and drawn `size` units wide. */
export function markPath(fill, x = 0, y = 0, size = 64) {
  const scale = size / 64;
  const transform =
    x || y || scale !== 1 ? ` transform="translate(${x} ${y}) scale(${scale})"` : '';
  return `<path fill="${fill}" fill-rule="evenodd"${transform} d="${MARK_D}"/>`;
}
