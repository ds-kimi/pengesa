// The sheets about motifs and motion.
import { HEX } from '../../drawing/colours.mjs';
import { lozenge, path, stepped } from '../../drawing/stairs.mjs';
import { value } from '../../drawing/value.mjs';
import { THEMES } from '../../surfaces/themes.mjs';
import { MOTION } from '../../tokens/data.mjs';

const drawing = (width, height, body) =>
  `<svg aria-hidden="true" viewBox="0 0 ${width} ${height}" width="100%">${body}</svg>`;

export function motifs() {
  const one = drawing(640, 150, path(HEX.thread, lozenge(320, 75, 14, 3, 380)));
  const broken = drawing(
    640,
    150,
    value({ x: 10, y: 45, width: 620, step: 9, theme: THEMES.paper }),
  );
  const edge = drawing(640, 150, path(HEX.ink, stepped(60, 25, 520, 100, 9, 2)));
  const items = [
    [one, 'The value', 'One long lozenge, blue: what a visitor sent is still one piece.'],
    [
      broken,
      'The value that broke',
      'Several pieces, red. The number of pieces says it before the colour does.',
    ],
    [
      edge,
      'The stepped edge',
      'Corners are cut in two stairs, never rounded. No shadow, no gradient, no blur.',
    ],
  ].map(([picture, name, words]) => `<div>${picture}<h3>${name}</h3><p>${words}</p></div>`);
  return `<section class="sheet"><h2>Everything is woven on a grid</h2>
<div class="row" style="--n:3">${items.join('')}</div>
<div class="row grow" style="--n:2"><figure><img src="06-pictures/rug.svg" alt="" class="grow" style="object-fit:cover;width:100%"><figcaption>The cloth: bands of lozenges and teeth, finished with a selvedge. It has no red but the mark.</figcaption></figure>
<figure><img src="06-pictures/gates.svg" alt="" class="grow" style="object-fit:cover;width:100%"><figcaption>The gate: open and lit, or shut and dark. The only round shape there is.</figcaption></figure></div></section>`;
}

export function motion() {
  const rows = Object.entries(MOTION).map(
    ([name, { ms, curve, use }]) =>
      `<tr><td><b>${name}</b></td><td>${ms} ms</td><td><code>${curve}</code></td><td>${use}</td></tr>`,
  );
  return `<section class="sheet night"><h2>Things arrive, sit, and leave</h2>
<p>A cloth is built row by row. A gate shuts at once and does not bounce. A line of text stays until it has been read twice. Nothing moves only to be moving.</p>
<table>${rows.join('')}</table>
<p class="quiet">In a file: <code>tokens.json</code> for a script, <code>tokens.css</code> for a page.</p></section>`;
}
