// The first sheet, and the voice.
import { LINES, SLOGAN } from '../../../copy.mjs';

export const cover = () => `<section class="sheet cover"><img src="06-pictures/kilim.svg" alt="">
<div><h1>pengesa</h1><p style="font-size:30px">Brand guidelines. The files are in the folder around this page.</p></div></section>`;

const NOT = [
  ['Blocks a call when a value changes what it does', 'Stops every attack'],
  ['A number with the file that measures it', 'Up to, the fastest, the leading'],
  ['What it misses, and where that is written', 'Silence about a limit'],
  ['Ann reads the invoice of Bob', 'Threat actors exploit vulnerabilities'],
];

export function voice() {
  const lines = Object.values(LINES).map(
    ({ text, use }) =>
      `<tr><td>${text}</td><td class="quiet">${use.replace(/\x60/g, '')}</td></tr>`,
  );
  const pairs = NOT.map(([say, not]) => `<tr><td>${say}</td><td class="quiet">${not}</td></tr>`);
  return `<section class="sheet"><h2>Say what it does, then stop</h2>
<p style="font:700 40px/1.2 Grotesk,sans-serif">${SLOGAN}</p>
<div class="row grow" style="--n:2;gap:64px"><div><table><tr><th>Beside the slogan</th><th>For</th></tr>${lines.join('')}</table></div>
<div><table><tr><th>Like this</th><th>Not like this</th></tr>${pairs.join('')}</table>
<p style="margin-top:28px">Write the name in lower case. Say <b>pen-GEH-sah</b>. Every claim comes from <code>docs/press.md</code>; if it is not there, the project does not make it.</p></div></div></section>`;
}
