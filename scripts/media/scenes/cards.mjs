// The end card of the recording and the hero still: the results of the real
// run in a few words, with the name and the slogan.
import { INK, PAPER, RED } from '../brand/mark.mjs';
import { brandSvgs } from '../brand/svg.mjs';
import { ONE_SENTENCE, SLOGAN } from '../copy.mjs';
import { escapeHtml } from './terminal.mjs';

const lockup = (height) =>
  brandSvgs()['lockup-on-dark.svg'].replace(/width="\d+" height="\d+"/, `height="${height}"`);

/** One row per injection attack: what it got with pengesa off, then in block mode. */
function resultRows(record) {
  const words = ['<strong>safe</strong>', '<em>exploited</em>'];
  const rows = record.off.results.attacks.map(
    (attack, i) =>
      `<tr><td>${escapeHtml(attack.name)}</td><td>${words[Number(attack.exploited)]}</td><td>${words[Number(record.block.results.attacks[i].exploited)]}</td></tr>`,
  );
  const normal = `<tr><td>Normal traffic</td><td>${record.off.results.normal} ok</td><td>${record.block.results.normal} ok</td></tr>`;
  return `<table><tr><th></th><th>pengesa off</th><th>block mode</th></tr>${rows.join('')}${normal}</table>`;
}

function cardCss(fonts, l, size) {
  return `${fonts}*{margin:0;box-sizing:border-box}
body{width:${l.width}px;height:${l.height}px;background:${INK};color:${PAPER};font-family:Grotesk;display:flex;flex-direction:column;justify-content:center;padding:0 ${l.pad * 2}px;gap:${size}px}
h1{font-size:${size * 1.5}px;line-height:1.1}p{font-size:${size * 0.75}px;color:#C9C9C4;line-height:1.35;max-width:${l.width * 0.8}px}
table{border-collapse:collapse;font-size:${size * 0.7}px}td,th{padding:${size * 0.18}px ${size * 0.5}px ${size * 0.18}px 0;text-align:left}
th{color:#8A8A84;font-weight:400}em{color:#F08A8E;font-style:normal}strong{color:#7FD39A}td:first-child{color:#D8D8D2}`;
}

/** Last frame: the name, the slogan, and the table of the real run. */
export function endCard(fonts, layout, record) {
  const size = layout.caption;
  return `<!doctype html><style>${cardCss(fonts, layout, size)}</style><div>${lockup(size * 1.9)}</div><h1>${SLOGAN}</h1>${resultRows(record)}`;
}

/** A still that works alone: the slogan, the sentence, and the table of the run. */
export function heroPage(fonts, layout, record) {
  const size = layout.caption;
  const style = `${cardCss(fonts, layout, size)}body{border-top:10px solid ${RED}}`;
  return `<!doctype html><style>${style}</style><div>${lockup(size * 1.9)}</div><h1>${SLOGAN}</h1><p>${ONE_SENTENCE}</p>${resultRows(record)}`;
}
