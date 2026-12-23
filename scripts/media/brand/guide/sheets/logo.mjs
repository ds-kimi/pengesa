// The sheets about the logo: its forms, its room, what is done wrong with it.
import { SMALLEST } from '../../tokens/data.mjs';

const image = (form, colours, style = 'width:100%') =>
  `<img src="01-logo/${form}/pengesa-${form}-${colours}.svg" alt="" style="${style}">`;

const shown = (kind, form, colours, words, width) =>
  `<figure class="grow"><div class="box ${kind} grow">${image(form, colours, `width:${width}px`)}</div><figcaption>${words}</figcaption></figure>`;

export const forms = () => `<section class="sheet"><h2>One mark, five forms</h2>
<div class="row grow" style="--n:3">
${shown('', 'horizontal', 'on-light', 'Side by side: the one to take when nothing speaks against it', 330)}
${shown('dark', 'horizontal', 'on-dark', 'The same on a dark ground', 330)}
${shown('red', 'horizontal', 'white', 'One colour, on red or on something busy', 330)}</div>
<div class="row grow" style="--n:4">
${shown('', 'stacked', 'on-light', 'Stacked: square and narrow places', 170)}
${shown('dark', 'slogan', 'on-dark', 'With the slogan: where nobody knows the name yet', 270)}
${shown('', 'mark', 'red', 'The mark: where the name is already written', 130)}
${shown('chart', 'wordmark', 'black', 'The name: in a row of other names', 230)}</div></section>`;

const NAMES = {
  mark: 'Mark',
  wordmark: 'Name alone',
  stacked: 'Stacked',
  horizontal: 'Side by side',
  slogan: 'With the slogan',
};

export function room() {
  const rows = Object.entries(NAMES)
    .map(([form, name]) => {
      const { px, mm } = SMALLEST[form];
      const colours = ['mark', 'wordmark'].includes(form) ? 'black' : 'on-light';
      return `<tr><td>${name}</td><td>${px} px</td><td>${mm} mm</td><td>${image(form, colours, `width:${px}px`)}</td></tr>`;
    })
    .join('');
  return `<section class="sheet"><h2>Leave it room, keep it readable</h2>
<div class="row grow" style="--n:2;gap:64px"><div style="display:flex;flex-direction:column;gap:28px"><img src="01-logo/clear-space.svg" alt="" style="width:100%">
<p>A quarter of the mark stays empty on every side. No text, no edge, no other logo comes closer.</p></div>
<div><table><tr><th>Form</th><th>On a screen</th><th>In print</th><th>At that size</th></tr>${rows}</table>
<p class="quiet" style="margin-top:28px">These are the smallest widths. Below one, take a simpler form.</p></div></div></section>`;
}

const WRONG = [
  ['', 'width:260px;transform:scale(1.35,.62)', 'on-light', 'Stretched'],
  ['', 'width:300px;transform:rotate(-12deg)', 'on-light', 'Turned'],
  ['', 'width:300px;filter:hue-rotate(210deg)', 'on-light', 'In another colour'],
  ['red', 'width:300px', 'on-dark', 'Red on red: take the white one'],
  ['', 'width:300px;filter:drop-shadow(8px 10px 6px #0008)', 'on-light', 'With a shadow or a glow'],
  ['', 'width:300px;opacity:.3', 'on-light', 'Faded into the ground'],
];

export function wrong() {
  const shownWrong = WRONG.map(
    ([kind, style, colours, words]) =>
      `<figure><div class="box ${kind} grow">${image('horizontal', colours, style)}</div><figcaption>${words}</figcaption></figure>`,
  );
  return `<section class="sheet"><h2>Not like this</h2><div class="row grow" style="--n:3;grid-auto-rows:1fr">${shownWrong.join('')}</div>
<p>The mark is not redrawn, and its gate is never closed. The logo does not say that the project endorses a person, a product or a service.</p></section>`;
}
