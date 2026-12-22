import type { StatusSnapshot } from '@pengesa/node/internal';
import type { StoredEvent } from '../../server/store.ts';
import { type Html, html } from '../html.ts';

/** What the panels show of the running app. */
export type AppStatus = Pick<
  StatusSnapshot,
  'detectors' | 'routes' | 'config' | 'mode' | 'forcedByEnv'
> & {
  hooks?: StatusSnapshot['hooks'];
  /** False when the process that wrote the status has ended. */
  alive?: boolean;
};

interface Seen {
  count: number;
  last: string;
}

/** How often each rule was in the events, and when last. */
function seenIn(events: readonly StoredEvent[]): Map<string, Seen> {
  const seen = new Map<string, Seen>();
  for (const { event } of events) {
    for (const id of new Set(event.findings.map(({ ruleId }) => ruleId))) {
      const { count, last } = seen.get(id) ?? { count: 0, last: '' };
      const isLater = event.time > last;
      seen.set(id, { count: count + 1, last: isLater ? event.time : last });
    }
  }
  return seen;
}

function doing({ config, mode, forcedByEnv }: AppStatus, id: string, off: boolean): string {
  if (off) return 'switched off after 20 failures and no success, tried again once a minute';
  if (mode === 'off') return 'off';
  // The setting of one rule wins over the mode, but not over PENGESA_MODE.
  return config?.rules?.[id] === 'block' && !forcedByEnv ? 'blocks' : 'reports';
}

/**
 * The detectors the app wrote for itself, as the running app has them. They
 * are counted over every event, not the filtered ones: a detector that never
 * reported is the one to look at before it is turned on.
 */
export function detectorsPanel(
  app: AppStatus | undefined,
  events: readonly StoredEvent[],
): Html | undefined {
  if (!app?.detectors?.length) return undefined;
  const seen = seenIn(events);
  const rows = app.detectors
    .map((one) => ({ ...one, ...(seen.get(one.id) ?? { count: 0, last: '' }) }))
    .sort((a, b) => Number(b.off) - Number(a.off) || b.count - a.count || a.id.localeCompare(b.id))
    .map(
      ({ id, on, off, count, last }) =>
        html`<tr><td><a href="/?rule=${encodeURIComponent(id)}"><code>${id}</code></a></td><td>${on}</td><td>${doing(app, id, off)}</td>
    <td class="num">${count}</td><td>${last ? last.slice(5, 19).replace('T', ' ') : html`<span class="muted">never</span>`}</td></tr>`,
    );
  return html`<section class="top routes"><h2>Detectors of this app</h2><table>
    <thead><tr><th>Detector</th><th>Looks at</th><th>${app.alive === false ? 'Before it stopped' : 'Now'}</th><th class="num">Events</th><th>Last</th></tr></thead>
    <tbody>${rows}</tbody></table></section>`;
}
