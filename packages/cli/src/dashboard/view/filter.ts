import type { SecurityEvent } from '@pengesa/core';
import { isAboutLine } from '../../events/summary/lines.ts';
import type { StoredEvent } from '../server/store.ts';

export type Outcome = 'block' | 'would' | 'flag' | 'error';

export interface Filter {
  rule?: string;
  ip?: string;
  /** The line that made the call: `lib/search.ts:14`. */
  line?: string;
  outcome?: Outcome;
}

const OUTCOMES = new Set<string>(['block', 'would', 'flag', 'error']);

/** How an event ended: blocked, flagged that block mode would stop, flagged, or an error. */
export function outcomeOf(event: SecurityEvent): Outcome {
  if (event.type !== 'flag') return event.type;
  return event.findings.some((finding) => finding.wouldBlock) ? 'would' : 'flag';
}

export function parseFilter(query: URLSearchParams): Filter {
  const filter: Filter = {};
  const rule = query.get('rule');
  const ip = query.get('ip');
  const line = query.get('line');
  const outcome = query.get('outcome');
  if (rule) filter.rule = rule;
  if (ip) filter.ip = ip;
  if (line) filter.line = line;
  if (outcome && OUTCOMES.has(outcome)) filter.outcome = outcome as Outcome;
  return filter;
}

export function applyFilter(events: readonly StoredEvent[], filter: Filter): StoredEvent[] {
  return events.filter(({ event }) => {
    if (filter.rule && !event.findings.some((f) => f.ruleId === filter.rule)) return false;
    if (filter.line && !event.findings.some((f) => f.at === filter.line && isAboutLine(f)))
      return false;
    if (filter.ip && (event.request.ip ?? 'unknown') !== filter.ip) return false;
    return !filter.outcome || outcomeOf(event) === filter.outcome;
  });
}

/** Query string of `filter` with `change` applied; `undefined` removes a key. */
export function linkTo(
  filter: Filter,
  change: Partial<Record<keyof Filter, string | undefined>>,
): string {
  const next = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filter, ...change })) {
    if (value) next.set(key, value);
  }
  const text = next.toString();
  return text ? `/?${text}` : '/';
}
