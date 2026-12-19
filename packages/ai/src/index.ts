import { VERSION } from '@pengesa/core';

export { ANTHROPIC_DEFAULT_MODEL, anthropicProvider } from './providers/anthropic.ts';
export { openAiProvider } from './providers/openai.ts';
export { type Env, OLLAMA_URL, type ProviderChoice, resolveProvider } from './providers/resolve.ts';
export { describeRequest, send } from './providers/send.ts';
export type { AiFetch, HttpRequest, Prompt, Provider } from './providers/types.ts';
export { type AiEvent, redactForAi } from './redact/event.ts';
export { scrub } from './redact/scrub.ts';
export { explainPrompt } from './tasks/explain.ts';
export type { Verdict } from './tasks/frame.ts';
export { REPORT_SAMPLE, reportPrompt } from './tasks/report.ts';
export { parseSuggestion, type Suggestion, suggestPrompt } from './tasks/suggest.ts';
export { parseTriage, type TriageItem, triagePrompt } from './tasks/triage.ts';

/** Name of this part of pengesa, as shown by `pengesa doctor`. */
export const part: string = 'ai';

/** Version of the engine this part was built with. */
export const engineVersion: string = VERSION;
