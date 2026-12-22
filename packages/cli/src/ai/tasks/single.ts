import {
  type AiEvent,
  explainPrompt,
  parseSuggestion,
  redactForAi,
  suggestPrompt,
} from '@pengesa/ai';
import { terminalSafe } from '../../output.ts';
import { formatSuggestion } from '../print.ts';
import { nthNewest } from '../select.ts';
import type { Build } from './types.ts';

/** `ai explain`: one event, newest first by `--event`. */
export const explain: Build = (events, selection) => {
  const event = nthNewest(events, selection.event);
  const redacted = redactForAi([event])[0] as AiEvent;
  return { prompt: explainPrompt(redacted), render: (answer) => `${terminalSafe(answer)}\n` };
};

/** `ai suggest`: verdict from the model, change built locally from the event. */
export const suggest: Build = (events, selection) => {
  const event = nthNewest(events, selection.event);
  const redacted = redactForAi([event])[0] as AiEvent;
  return {
    prompt: suggestPrompt(redacted),
    render: (answer) => formatSuggestion(event, parseSuggestion(answer, event)),
  };
};
