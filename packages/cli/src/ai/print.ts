import type { Suggestion, TriageItem } from '@pengesa/ai';
import type { SecurityEvent } from '@pengesa/core';
import { terminalSafe } from '../output.ts';

// Kept on one line: a model that a payload talked into it could otherwise write
// a "proposed change" of its own under the verdict.
const flat = (text: string): string => terminalSafe(text.replace(/\s+/g, ' '));

function oneLine(event: SecurityEvent): string {
  const rules = [...new Set(event.findings.map((f) => f.ruleId))].join(', ');
  const at = event.findings.find((f) => f.at)?.at;
  return flat(
    `${event.time.slice(0, 19).replace('T', ' ')} ${event.request.method} ${event.request.path} ${rules}${at ? ` at ${at}` : ''}`,
  );
}

/** Triage verdicts grouped, each with the event it is about. */
export function formatTriage(
  events: readonly SecurityEvent[],
  items: readonly TriageItem[],
): string {
  const groups: Record<string, string[]> = { attack: [], 'false-positive': [], unclear: [] };
  for (const item of items) {
    const event = events[item.n - 1];
    if (event) groups[item.verdict]?.push(`  ${oneLine(event)}\n    ${flat(item.reason)}`);
  }
  const titles: Record<string, string> = {
    attack: 'Attacks',
    'false-positive': 'Likely false positives (check, then see pengesa ai suggest)',
    unclear: 'Unclear',
  };
  const parts = Object.entries(groups)
    .filter(([, lines]) => lines.length)
    .map(([key, lines]) => `${titles[key]} (${lines.length}):\n${lines.join('\n')}`);
  const missing = events.length - items.length;
  if (missing > 0) parts.push(`${missing} events got no usable verdict.`);
  return `${parts.join('\n\n')}\n`;
}

/** A suggestion: the verdict, the model's reason, and the change to apply by hand. */
export function formatSuggestion(event: SecurityEvent, suggestion: Suggestion): string {
  const head = `${oneLine(event)}\nVerdict: ${suggestion.verdict}\n${flat(suggestion.reason)}\n`;
  if (!suggestion.diff) return `${head}\nNo config change proposed.\n`;
  return `${head}\nProposed change to your pengesa config (not applied):\n${suggestion.diff}\n`;
}
