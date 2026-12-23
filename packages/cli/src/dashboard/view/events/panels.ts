import type { SecurityEvent } from '@pengesa/core';
import type { Count, Stats } from '../../../events/summary/stats.ts';
import { type Filter, linkTo } from '../filter.ts';
import { type Html, html } from '../html.ts';

const BUCKETS = 48;

function card(label: string, value: number, href: string, tone: string): Html {
  return html`<a class="card ${tone}" href="${href}"><span class="n">${value}</span><span>${label}</span></a>`;
}

/** Counts by outcome; each one links to the timeline filtered on it. */
export function cards(stats: Stats, filter: Filter): Html {
  return html`<nav class="cards">
    ${card('events', stats.total, linkTo(filter, { outcome: undefined }), 'all')}
    ${card('blocked', stats.blocked, linkTo(filter, { outcome: 'block' }), 'block')}
    ${card('would block', stats.wouldBlock, linkTo(filter, { outcome: 'would' }), 'would')}
    ${card('flagged only', stats.flagged - stats.wouldBlock, linkTo(filter, { outcome: 'flag' }), 'flag')}
    ${card('errors', stats.errors, linkTo(filter, { outcome: 'error' }), 'error')}
  </nav>`;
}

/**
 * Events over time as bars, from the first event shown to the last. Drawn
 * as SVG attributes, not inline styles, which the page policy forbids.
 */
export function activity(events: readonly SecurityEvent[]): Html {
  const times = events.map((event) => Date.parse(event.time));
  if (!times.length) return html``;
  const start = Math.min(...times);
  const span = Math.max(Math.max(...times) - start, 60_000);
  const counts = new Array<number>(BUCKETS).fill(0);
  for (const time of times) {
    const i = Math.min(BUCKETS - 1, Math.floor(((time - start) / span) * BUCKETS));
    counts[i] = (counts[i] ?? 0) + 1;
  }
  const peak = Math.max(...counts);
  const bars = counts.map((count, i) => {
    const height = count ? Math.max(2, Math.round((count / peak) * 56)) : 0;
    const at = new Date(start + (span / BUCKETS) * i).toISOString().slice(0, 16).replace('T', ' ');
    return html`<rect x="${i * 10}" y="${60 - height}" width="8" height="${height}"><title>${at}: ${count}</title></rect>`;
  });
  return html`<figure class="activity"><svg viewBox="0 0 ${BUCKETS * 10} 60" role="img" aria-label="Events over time">${bars}</svg>
    <figcaption><span>${new Date(start).toISOString().slice(0, 16).replace('T', ' ')}</span><span>${new Date(start + span).toISOString().slice(0, 16).replace('T', ' ')} UTC</span></figcaption></figure>`;
}

/** A ranked list whose entries filter the timeline on that rule or address. */
export function topList(
  title: string,
  rows: readonly Count[],
  key: 'rule' | 'ip',
  filter: Filter,
): Html {
  const items = rows.map(
    (row) =>
      html`<li><a href="${linkTo(filter, { [key]: row.key })}"><code>${row.key}</code><span>${row.count}</span></a></li>`,
  );
  return html`<section class="top"><h2>${title}</h2>${rows.length ? html`<ol>${items}</ol>` : html`<p class="muted">None in these events.</p>`}</section>`;
}
