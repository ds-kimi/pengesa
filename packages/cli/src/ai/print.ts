import type { Suggestion, TriageItem } from '@pengesa/ai';
import type { SecurityEvent } from '@pengesa/core';

// Model output reaches a terminal. Escape sequences in it (which an attack
// payload can coax a model into repeating) could rewrite the screen or the
// title bar, so every control character but newline and tab is removed.
export function terminalSafe(text: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: matching them is the point
  return text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '');
}

function oneLine(event: SecurityEvent): string {
  const rules = [...new Set(event.findings.map((f) => f.ruleId))].join(', ');
  return terminalSafe(
    `${event.time.slice(0, 19).replace('T', ' ')} ${event.request.method} ${event.request.path} ${rules}`,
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
    if (event) groups[item.verdict]?.push(`  ${oneLine(event)}\n    ${terminalSafe(item.reason)}`);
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
  const head = `${oneLine(event)}\nVerdict: ${suggestion.verdict}\n${terminalSafe(suggestion.reason)}\n`;
  if (!suggestion.diff) return `${head}\nNo config change proposed.\n`;
  return `${head}\nProposed change to your pengesa config (not applied):\n${suggestion.diff}\n`;
}
