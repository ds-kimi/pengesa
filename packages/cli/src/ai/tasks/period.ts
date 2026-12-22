import { parseTriage, redactForAi, reportPrompt, triagePrompt } from '@pengesa/ai';
import { terminalSafe } from '../../output.ts';
import { formatTriage } from '../print.ts';
import { toTriage } from '../select.ts';
import type { Build } from './types.ts';

/** `ai triage`: the newest flagged events of the period. */
export const triage: Build = (events, selection) => {
  const picked = toTriage(events, selection.limit);
  if (!picked.length) throw new Error('no flagged events in this period to triage');
  return {
    prompt: triagePrompt(redactForAi(picked)),
    render: (answer) => formatTriage(picked, parseTriage(answer, picked.length)),
  };
};

/** `ai report`: every event of the period, counted, with the newest as a sample. */
export const report: Build = (events, _selection, period) => {
  if (!events.length) throw new Error('no events in this period');
  return {
    prompt: reportPrompt(redactForAi(events), period),
    render: (answer) => `${terminalSafe(answer)}\n`,
  };
};
