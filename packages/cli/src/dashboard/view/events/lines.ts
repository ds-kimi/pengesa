import type { SecurityEvent } from '@pengesa/core';
import { firstOf, type LineToFix, linesToFix } from '../../../events/summary/lines.ts';
import { type Filter, linkTo } from '../filter.ts';
import { type Html, html } from '../html.ts';

const MAX_LINES = 50;
const MAX_ROUTES = 5;

function row({ at, count, rules, routes }: LineToFix, filter: Filter): Html {
  const { shown, more } = firstOf(routes, MAX_ROUTES);
  return html`<tr><td><a href="${linkTo(filter, { line: at })}"><code>${at}</code></a></td><td class="num">${count}</td>
    <td><code>${[...rules].join(', ')}</code></td><td><code>${shown.join(', ')}</code>${more ? ` and ${more} more` : ''}</td></tr>`;
}

/**
 * The lines of the app that made the calls reported, each linking to its
 * events. Left out when no event names one, as those of older versions.
 */
export function linesPanel(events: readonly SecurityEvent[], filter: Filter): Html | undefined {
  const { title, lines, unknown } = linesToFix(events);
  if (!lines.length) return undefined;
  const { shown, more } = firstOf(lines, MAX_LINES);
  return html`<section class="top routes lines"><h2>${title}</h2><table>
    <thead><tr><th>Line</th><th class="num">Events</th><th>Rules</th><th>Routes</th></tr></thead>
    <tbody>${shown.map((line) => row(line, filter))}</tbody></table>
    ${more ? html`<p class="muted">${more} more lines with fewer events.</p>` : ''}${unknown ? html`<p class="muted">Events of calls whose line is not known: ${unknown}.</p>` : ''}</section>`;
}
