// The sheets about colour and type.
import { HEX } from '../../drawing/colours.mjs';
import { COLOURS } from '../../tokens/data.mjs';
import { contrast } from '../contrast.mjs';

const onIt = (hex) => (contrast(hex, HEX.paper) > contrast(hex, HEX.ink) ? HEX.paper : HEX.ink);

function swatch([name, { hex, use }], tall) {
  const text = onIt(hex);
  return `<div style="background:${hex};color:${text};padding:18px 20px;min-height:${tall}px;outline:2px solid ${HEX.chartLine};outline-offset:-2px"><h3>${name} <code>${hex}</code></h3><span style="font-size:17px;line-height:1.3;display:block">${use}</span></div>`;
}

export function colours() {
  const all = Object.entries(COLOURS);
  const pairs = [
    ['paper on night', HEX.paper, HEX.night],
    ['ink on paper', HEX.ink, HEX.paper],
    ['paper on red', HEX.paper, HEX.red],
    ['red on night, shapes only', HEX.red, HEX.night],
  ].map(([words, a, b]) => `${words} ${contrast(a, b).toFixed(1)}:1`);
  return `<section class="sheet"><h2>Red means one thing</h2>
<p>It is the mark. Anywhere else it is a value that broke out, or a call that was refused. The ground is the blue of the dye, not black.</p>
<div class="row" style="--n:4;gap:14px">${all.map((one) => swatch(one, 118)).join('')}</div>
<p class="quiet">Contrast: ${pairs.join(' · ')}</p></section>`;
}

export const type = () => `<section class="sheet"><h2>Two voices</h2>
<div class="row grow" style="--n:2;gap:64px"><div><p style="font:700 150px/1 Grotesk,sans-serif;letter-spacing:-.02em">Aa Gg</p><h3 style="margin:28px 0 8px">Space Grotesk</h3>
<p>Bold for headlines, close together: line height 1.08, tracking -0.015 em. Regular for what stands under them. Sentences, with a full stop. No capitals for effect.</p>
<p style="font:700 60px/1.08 Grotesk,sans-serif;letter-spacing:-.015em;margin-top:36px">Stops attacks at the dangerous call.</p></div>
<div><p style="font:700 150px/1 Mono,monospace">0O1l</p><h3 style="margin:28px 0 8px">JetBrains Mono</h3>
<p>For what a machine reads: a query, a command, a value. Never for a label or for decoration.</p>
<p style="font:400 40px/1.5 Mono,monospace;margin-top:36px">npx pengesa init</p></div></div>
<p class="quiet">Both are under the SIL Open Font Licence 1.1. The site is set in Atkinson Hyperlegible Next, which stays there.</p></section>`;
