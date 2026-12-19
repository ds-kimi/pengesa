import { allowEntryFor, allowSource, type SecurityEvent } from '@pengesa/core';
import type { Prompt } from '../providers/types.ts';
import type { AiEvent } from '../redact/event.ts';
import { DATA_NOT_INSTRUCTIONS, eventsBlock, jsonIn, VERDICTS, type Verdict } from './frame.ts';

export interface Suggestion {
  verdict: Verdict;
  reason: string;
  /** A config change for the human to apply, as a diff; none when nothing should change. */
  diff: string | undefined;
}

/** `ai suggest`: is this event a false positive, and what should change. */
export function suggestPrompt(event: AiEvent): Prompt {
  return {
    system: `${DATA_NOT_INSTRUCTIONS}

Decide whether the one event given is a deliberate "attack", a "false-positive" (legitimate traffic a rule matched by mistake) or "unclear". Answer with only a JSON object:
{"verdict": "false-positive", "reason": "at most 60 words"}`,
    user: eventsBlock([event]),
    maxTokens: 1000,
  };
}

// The model picks a verdict; the change itself is built here from the event,
// so model output can never become config text.
function changeFor(event: SecurityEvent, verdict: Verdict): string | undefined {
  if (verdict === 'false-positive') {
    const entry = allowEntryFor(event);
    return entry && ` allow: [\n+  ${allowSource(entry)},\n ],`;
  }
  if (verdict !== 'attack' || event.type !== 'flag') return undefined;
  const preview = event.findings.find((f) => f.level === 'preview' && !f.wouldBlock);
  if (preview) return ` rules: {\n+  ${JSON.stringify(preview.ruleId)}: 'block',\n },`;
  if (event.mode === 'monitor' && event.findings.some((f) => f.wouldBlock))
    return `-mode: 'monitor',\n+mode: 'block',`;
  return undefined;
}

/**
 * The model's verdict with the matching change. Throws when the answer has
 * no valid verdict: a half-read answer is not shown as advice.
 */
export function parseSuggestion(text: string, event: SecurityEvent): Suggestion {
  const answer = jsonIn(text, '{') as { verdict?: unknown; reason?: unknown } | undefined;
  if (typeof answer?.verdict !== 'string' || !VERDICTS.has(answer.verdict))
    throw new Error('the model answer had no verdict');
  const verdict = answer.verdict as Verdict;
  const reason = typeof answer.reason === 'string' ? answer.reason.slice(0, 600) : '';
  return { verdict, reason, diff: changeFor(event, verdict) };
}
