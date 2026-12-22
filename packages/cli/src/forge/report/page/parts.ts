import { type Html, html } from '../../../dashboard/view/html.ts';
import { STATES } from '../facts/coverage.ts';
import type { Facts } from '../facts/facts.ts';
import { MEANING } from '../words.ts';

const WIDTH = 960;
const GAP = 2;
/** A state with one way in among thousands still has to be seen. */
const THIN = 4;

/** Never rounded to all or to none: 999 of 1,000 leaves one that nobody watches. */
function share(count: number, all: number): string {
  const rounded = Math.round((count / all) * 100);
  if (rounded === 100 && count < all) return '>99%';
  return rounded === 0 && count ? '<1%' : `${rounded}%`;
}

/** Who looks after the ways in that may reach something: one bar, and its numbers in a table. */
export function states({ states: list, reaching }: Facts): Html {
  if (!reaching) return html``;
  const room = WIDTH - GAP * (list.length - 1) - THIN * list.length;
  let x = 0;
  const parts = list.map(({ state, label, count }) => {
    const width = THIN + (count / reaching) * room;
    const part = html`<rect class="s-${state}" x="${x.toFixed(1)}" width="${width.toFixed(1)}" height="28" rx="3"><title>${label}: ${count}</title></rect>`;
    x += width + GAP;
    return part;
  });
  const rows = list.map(
    ({ state, label, count }) =>
      html`<tr><td><span class="key s-${state}"></span>${label}</td><td class="num">${count}</td><td class="num">${share(count, reaching)}</td></tr>`,
  );
  return html`<figure><svg class="bar" viewBox="0 0 ${WIDTH} 28" preserveAspectRatio="none" role="img" aria-label="Who looks after the ways in, as in the table below">${parts}</svg>
<table><thead><tr><th>Ways in that may reach a dangerous call</th><th class="num">Count</th><th class="num">Share</th></tr></thead><tbody>${rows}</tbody></table></figure>
<p class="muted">${MEANING}</p>`;
}

export function reach({ columns, kinds }: Facts): Html {
  if (!kinds.length) return html`<p>No way in was found.</p>`;
  const number = (n: number) => html`<td class="num ${n ? '' : 'zero'}">${n}</td>`;
  const rows = kinds.map(
    ({ label, total, cells }) =>
      html`<tr><td>${label}</td>${number(total)}${cells.map(number)}</tr>`,
  );
  const heads = ['Ways in', ...columns].map((name) => html`<th class="num">${name}</th>`);
  return html`<div class="wide"><table><thead><tr><th>Kind</th>${heads}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

/** The ways in nobody answers for, by name. Only in a detailed report. */
export function open({ open: list }: Facts): Html {
  if (!list?.length) return html``;
  const rows = list.map(
    ({ id, reaches, at }) =>
      html`<tr><td><code>${id}</code></td><td>${reaches}</td><td><code>${at}</code></td></tr>`,
  );
  return html`<h2>${STATES.open}</h2><div class="wide"><table><thead><tr><th>Way in</th><th>May reach</th><th>Code</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
