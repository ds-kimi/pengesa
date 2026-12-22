import type { SecurityEvent } from '@pengesa/core';
import { allowSnippet } from '../events/summary/allow.ts';
import type { Count, Stats } from '../events/summary/stats.ts';
import { code, table, word } from './markdown.ts';

export function totals(stats: Stats): string {
  return table(
    ['Outcome', 'Events'],
    [
      ['Blocked', String(stats.blocked)],
      ['Flagged', String(stats.flagged)],
      ['Flagged that block mode would have stopped', String(stats.wouldBlock)],
      ['Internal errors (request allowed)', String(stats.errors)],
    ],
  );
}

export function counts(title: string, label: string, rows: readonly Count[]): string {
  if (!rows.length) return '';
  return `## ${title}\n\n${table(
    [label, 'Events'],
    rows.map((r) => [code(r.key), String(r.count)]),
  )}\n`;
}

function verdict(event: SecurityEvent): string {
  if (event.type !== 'flag') return event.type;
  return event.findings.some((f) => f.wouldBlock) ? 'would block' : 'flag';
}

/** The latest blocks and would-blocks: what a reader acts on first. */
export function notable(events: readonly SecurityEvent[], limit = 15): string {
  const picked = events
    .filter((e) => verdict(e) !== 'flag')
    .slice(-limit)
    .reverse();
  if (!picked.length) return '';
  const rows = picked.map((event) => {
    const [first] = event.findings;
    return [
      event.time.replace('T', ' ').slice(0, 19),
      verdict(event),
      `${word(event.request.method)} ${code(event.request.path)}`,
      first ? code(first.ruleId) : '',
      first?.value ? code(first.value) : '',
    ];
  });
  return `## Latest blocks\n\n${table(['Time (UTC)', 'Outcome', 'Request', 'Rule', 'Value'], rows)}\n`;
}

/**
 * One allow entry per path and rule set seen, for the findings the reader
 * judges to be false positives. Proposed, never applied.
 */
export function allowSection(events: readonly SecurityEvent[], limit = 10): string {
  const snippets = new Set<string>();
  for (const event of events) {
    const snippet = allowSnippet(event);
    if (snippet && snippets.size < limit) snippets.add(snippet);
  }
  if (!snippets.size) return '';
  const body = [...snippets].map((s) => `  ${s},`).join('\n');
  return `## If one of these is a false positive\n\nAdd the matching entry to \`allow\` in your config, after checking the request:\n\n\`\`\`ts\nallow: [\n${body}\n]\n\`\`\`\n`;
}
