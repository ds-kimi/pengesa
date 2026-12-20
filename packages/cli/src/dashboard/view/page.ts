import { VERSION } from '@pengesa/core';
import type { RouteRecord } from '@pengesa/node/internal';
import { summarize } from '../../events/summary/stats.ts';
import type { StoredEvent } from '../server/store.ts';
import { applyFilter, type Filter, linkTo } from './filter.ts';
import { type Html, html, raw } from './html.ts';
import { activity, cards, topList } from './panels.ts';
import { routesPanel } from './routes/panel.ts';
import { SCRIPT } from './script.ts';
import { STYLE } from './style.ts';
import { timeline } from './timeline.ts';

function chips(filter: Filter): Html {
  const set = (Object.entries(filter) as [keyof Filter, string][]).filter(([, value]) => value);
  if (!set.length) return html``;
  const links = set.map(
    ([key, value]) =>
      html`<a href="${linkTo(filter, { [key]: undefined })}" aria-label="Remove filter ${key}: ${value}">${key}: ${value} ×</a>`,
  );
  return html`<nav class="filters">${links}<a href="/">Clear filters</a></nav>`;
}

/** The part of the page that live updates replace. */
export function renderMain(
  all: readonly StoredEvent[],
  filter: Filter,
  routes: readonly RouteRecord[] = [],
): Html {
  const events = applyFilter(all, filter);
  const plain = events.map((stored) => stored.event);
  const stats = summarize(plain);
  return html`${chips(filter)}${cards(stats, filter)}
    <div class="grid">${activity(plain)}${topList('Top rules', stats.rules, 'rule', filter)}${topList('Top sources', stats.sources, 'ip', filter)}</div>
    ${routesPanel(routes)}${timeline(events, Object.values(filter).some(Boolean))}`;
}

/** The whole page. `sources` says where events come from, shown in the header. */
export function renderPage(
  all: readonly StoredEvent[],
  filter: Filter,
  sources: string,
  nonce: string,
  routes: readonly RouteRecord[] = [],
): string {
  return html`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>pengesa dashboard</title>
<style nonce="${nonce}">${raw(STYLE)}</style></head>
<body><header><h1>pengesa</h1><span class="muted">${sources} · ${VERSION}</span><span class="live" role="status">connecting</span></header>
<main>${renderMain(all, filter, routes)}</main>
<script nonce="${nonce}">${raw(SCRIPT)}</script></body></html>`.html;
}
