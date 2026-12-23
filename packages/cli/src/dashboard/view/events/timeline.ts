import type { EventFinding, SecurityEvent } from '@pengesa/core';
import { allowSnippet } from '../../../events/summary/allow.ts';
import type { StoredEvent } from '../../server/store.ts';
import { type Outcome, outcomeOf } from '../filter.ts';
import { type Html, html } from '../html.ts';

/** Rows rendered at most; the counts above still cover every event. */
const SHOWN = 300;

const LABELS: Record<Outcome, string> = {
  block: 'blocked',
  would: 'would block',
  flag: 'flagged',
  error: 'error',
};

function finding(f: EventFinding): Html {
  const where = f.source ? `${f.source}${f.key ? ` "${f.key}"` : ''}` : 'request';
  return html`<div class="finding">
    <p><code>${f.ruleId}</code> <span class="tag">${f.level}</span> ${f.reason}</p>
    <p class="muted">from ${where} · action ${f.action}${f.wouldBlock ? ' · blocks in block mode' : ''}</p>
    ${f.at ? html`<p>at <code>${f.at}</code>${f.via?.length ? html`<span class="muted"> called from ${f.via.join(', ')}</span>` : ''}</p>` : ''}
    ${f.value ? html`<pre>${f.value}</pre>` : ''}
  </div>`;
}

function allowBlock(event: SecurityEvent): Html {
  const snippet = allowSnippet(event);
  if (!snippet || event.type === 'error') return html``;
  return html`<div class="allow"><p>False positive? Add to <code>allow</code> in your config:</p>
    <pre><code>${snippet}</code></pre><button type="button" data-copy="${snippet}">Copy</button></div>`;
}

function row({ id, event }: StoredEvent): Html {
  const outcome = outcomeOf(event);
  const { method, path, ip, userAgent } = event.request;
  const rules = [...new Set(event.findings.map((f) => f.ruleId))].join(', ');
  return html`<details id="e${id}" class="event ${outcome}">
    <summary><time>${event.time.slice(5, 19).replace('T', ' ')}</time><span class="badge">${LABELS[outcome]}</span>
      <span class="req"><b>${method}</b> ${path}</span><code class="rules">${rules || event.error || ''}</code><span class="ip">${ip ?? ''}</span></summary>
    <div class="detail">
      <p class="muted">${event.time} · mode ${event.mode} · engine ${event.engine}${userAgent ? ` · ${userAgent}` : ''}${event.timedOut ? ' · time budget ran out' : ''}</p>
      ${event.findings.map(finding)}${event.error ? html`<pre>${event.error}</pre>` : ''}
      ${allowBlock(event)}
    </div>
  </details>`;
}

function empty(filtered: boolean): Html {
  if (filtered)
    return html`<p class="empty">No events match these filters. <a href="/">Clear filters</a></p>`;
  return html`<p class="empty">No events yet. Each request pengesa flags or blocks shows up here as it happens.</p>`;
}

/** Newest first, each row opening on its findings, matched values and allow snippet. */
export function timeline(events: readonly StoredEvent[], filtered = false): Html {
  if (!events.length) return empty(filtered);
  const shown = events.slice(-SHOWN).reverse();
  const more = events.length - shown.length;
  return html`<section class="timeline">${shown.map(row)}${more > 0 ? html`<p class="muted">${more} older events not shown.</p>` : ''}</section>`;
}
