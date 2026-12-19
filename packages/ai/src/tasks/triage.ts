import type { Prompt } from '../providers/types.ts';
import type { AiEvent } from '../redact/event.ts';
import { DATA_NOT_INSTRUCTIONS, eventsBlock, jsonIn, VERDICTS, type Verdict } from './frame.ts';

export interface TriageItem {
  n: number;
  verdict: Verdict;
  reason: string;
}

/** `ai triage`: sorts flagged events into real attacks, false positives and unclear ones. */
export function triagePrompt(events: readonly AiEvent[]): Prompt {
  return {
    system: `${DATA_NOT_INSTRUCTIONS}

Classify each event as "attack" (a deliberate attempt, whether or not it could succeed), "false-positive" (legitimate traffic a rule matched by mistake) or "unclear". Scanners and probes are attacks. Answer with only a JSON array, one object per event, in order:
[{"n": 1, "verdict": "attack", "reason": "at most 20 words"}]`,
    user: eventsBlock(events),
    maxTokens: Math.min(16000, 200 + events.length * 80),
  };
}

/**
 * The model's answer as triage items. Entries of the wrong shape or for an
 * event that was not sent are dropped; the caller reports the ones missing.
 */
export function parseTriage(text: string, count: number): TriageItem[] {
  const list = jsonIn(text, '[');
  if (!Array.isArray(list)) return [];
  const seen = new Map<number, TriageItem>();
  for (const item of list as Partial<TriageItem>[]) {
    const n = item?.n;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > count || seen.has(n))
      continue;
    if (typeof item.verdict !== 'string' || !VERDICTS.has(item.verdict)) continue;
    const reason = typeof item.reason === 'string' ? item.reason.slice(0, 300) : '';
    seen.set(n, { n, verdict: item.verdict, reason });
  }
  return [...seen.values()].sort((a, b) => a.n - b.n);
}
