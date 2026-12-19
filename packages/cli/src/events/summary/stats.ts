import type { SecurityEvent } from '@pengesa/core';

export interface Count {
  key: string;
  count: number;
}

export interface Stats {
  total: number;
  blocked: number;
  flagged: number;
  /** Flagged events that block mode would have stopped. */
  wouldBlock: number;
  errors: number;
  first: string | undefined;
  last: string | undefined;
  rules: Count[];
  sources: Count[];
  paths: Count[];
}

function top(counts: Map<string, number>, limit: number): Count[] {
  return [...counts]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
    .slice(0, limit);
}

function add(counts: Map<string, number>, key: string): void {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

/** Path without its query string: what an allow entry matches. */
export function pathOnly(path: string): string {
  const cut = path.search(/[?#]/);
  return cut < 0 ? path : path.slice(0, cut);
}

/** Counts by outcome, and the most frequent rules, client addresses and paths. */
export function summarize(events: readonly SecurityEvent[], limit = 10): Stats {
  const rules = new Map<string, number>();
  const sources = new Map<string, number>();
  const paths = new Map<string, number>();
  const stats = { total: events.length, blocked: 0, flagged: 0, wouldBlock: 0, errors: 0 };
  for (const event of events) {
    if (event.type === 'block') stats.blocked++;
    else if (event.type === 'error') stats.errors++;
    else stats.flagged++;
    if (event.type === 'flag' && event.findings.some((f) => f.wouldBlock)) stats.wouldBlock++;
    for (const finding of event.findings) add(rules, finding.ruleId);
    add(sources, event.request.ip ?? 'unknown');
    add(paths, pathOnly(event.request.path));
  }
  const times = events.map((e) => e.time).sort();
  return {
    ...stats,
    first: times[0],
    last: times[times.length - 1],
    rules: top(rules, limit),
    sources: top(sources, limit),
    paths: top(paths, limit),
  };
}
