import type { RouteRecord } from '@pengesa/node/internal';
import { type Html, html } from '../html.ts';

function row(route: RouteRecord): Html {
  const statuses = Object.entries(route.statuses)
    .map(([group, count]) => `${group} ${count}`)
    .join(' · ');
  const body = Object.entries(route.body).map(([path, type]) => `${path}: ${type}`);
  return html`<tr><td><code>${route.method} ${route.path}</code></td><td class="num">${route.hits}</td><td>${statuses}</td>
    <td>${route.sinks.length ? html`<code>${route.sinks.join(', ')}</code>` : html`<span class="muted">none</span>`}</td>
    <td><code>${[...route.params, ...body].join(', ')}</code></td></tr>`;
}

/**
 * The routes the running app has served, from its status file: which reach
 * a sink, and the input names they take. Routes reaching a sink come first,
 * the ones to watch before turning block on.
 */
export function routesPanel(routes: readonly RouteRecord[]): Html {
  if (!routes.length)
    return html`<section class="top routes"><h2>Routes</h2><p class="muted">No routes served yet. They appear once the app runs with pengesa installed and serves a request.</p></section>`;
  const sorted = [...routes].sort(
    (a, b) => b.sinks.length - a.sinks.length || b.hits - a.hits || a.path.localeCompare(b.path),
  );
  return html`<section class="top routes"><h2>Routes</h2><table>
    <thead><tr><th>Route</th><th class="num">Hits</th><th>Status</th><th>Sinks</th><th>Inputs</th></tr></thead>
    <tbody>${sorted.map(row)}</tbody></table></section>`;
}
