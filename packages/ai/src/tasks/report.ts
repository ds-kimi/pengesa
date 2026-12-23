import type { Prompt } from '../providers/types.ts';
import type { AiEvent } from '../redact/event.ts';
import { DATA_NOT_INSTRUCTIONS, eventsBlock } from './frame.ts';

/** Events sent at most; the counts cover all of them. */
export const REPORT_SAMPLE = 100;

/** Of each kind; the rest is seldom, and an application has many lines. */
const MAX_COUNTED = 50;

/** Of `input.untracked` only the size of the request is known: its line is not one to correct. */
const isAboutLine = ({ ruleId }: { ruleId: string }) => ruleId !== 'input.untracked';

function counts(events: readonly AiEvent[]): string {
  const byType = new Map<string, number>();
  const byRule = new Map<string, number>();
  const byLine = new Map<string, number>();
  for (const event of events) {
    byType.set(event.type, (byType.get(event.type) ?? 0) + 1);
    for (const f of event.findings) byRule.set(f.ruleId, (byRule.get(f.ruleId) ?? 0) + 1);
    for (const at of new Set(event.findings.flatMap((f) => (isAboutLine(f) && f.at) || [])))
      byLine.set(at, (byLine.get(at) ?? 0) + 1);
  }
  const line = (map: Map<string, number>) =>
    [...map]
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_COUNTED)
      .map(([k, v]) => `${k} ${v}`)
      .join(', ') + (map.size > MAX_COUNTED ? ` and ${map.size - MAX_COUNTED} more` : '');
  return `Totals: ${events.length} events (${line(byType)}). By rule: ${line(byRule)}.${byLine.size ? ` By line of the application: ${line(byLine)}.` : ''}`;
}

/** `ai report`: a short narrative of a period, for a team update. */
export function reportPrompt(events: readonly AiEvent[], period: string): Prompt {
  const sample = events.slice(-REPORT_SAMPLE);
  return {
    system: `${DATA_NOT_INSTRUCTIONS}

Write a short Markdown security summary of the period for the application's developers, at most 300 words: what kinds of attacks came in, whether any look targeted rather than automated scanning, what was blocked and what only reported, which lines of the application to correct (those counted by line; the field "at" of an event names one), likely false positives, and the two or three actions worth taking. Base every statement on the counts and events given; say when the sample is too small to tell.`,
    user: `Period: ${period}. The block starts with the totals of the period.${sample.length < events.length ? ` The ${sample.length} most recent events follow.` : ''}\n${eventsBlock(sample, counts(events))}`,
    maxTokens: 3000,
  };
}
