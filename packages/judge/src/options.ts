import type { Prompt } from '@pengesa/ai';
import { type Reviewer, type ReviewWait, refuseConfig } from '@pengesa/core';
import { createReader } from './values.ts';

/** Calls to the model, at most, by this instance. */
export interface JudgeBudget {
  /** Default 10. */
  perMinute?: number;
  /** Default 500. */
  perDay?: number;
}

export interface JudgeOptions {
  /** Default: `PENGESA_AI_PROVIDER`, then whichever API key is set. */
  provider?: 'anthropic' | 'openai' | 'ollama';
  /** Default: `PENGESA_AI_MODEL`, then a small Claude model with `anthropic`. */
  model?: string;
  /** Default: `PENGESA_AI_BASE_URL`, then the provider's own address. */
  baseUrl?: string;
  /** Asks the model yourself, instead of the three options above. */
  ask?: (prompt: Prompt) => Promise<string>;
  /** Reported requests from one client before the model is asked. Default 3. */
  minReports?: number;
  /** How far back the reports of a client are read together. Default `'5m'`. */
  window?: number | string;
  /** How long a client judged to be attacking is held. Default `'10m'`. */
  hold?: number | string;
  /** Longest wait for the model's answer. Default `'20s'`. */
  timeout?: number | string;
  budget?: JudgeBudget;
  /**
   * Routes on which a reported request waits for the verdict, up to
   * `timeoutMs`, then goes through. Off by default.
   */
  wait?: ReviewWait;
}

/** The options with their defaults, durations in ms. */
export interface Settings {
  minReports: number;
  windowMs: number;
  holdMs: number;
  timeoutMs: number;
  perMinute: number;
  perDay: number;
  wait: Reviewer['wait'];
}

const KNOWN = new Set(
  'provider model baseUrl ask minReports window hold timeout budget wait'.split(' '),
);

/** Reads the options. Throws `PENGESA_CONFIG` with every problem. */
export function readOptions(raw: JudgeOptions): Settings {
  const read = createReader();
  for (const key of Object.keys(raw))
    if (!KNOWN.has(key)) read.problems.push(`unknown option "${key}"`);
  const budget = raw.budget ?? {};
  if (typeof budget !== 'object') read.problems.push('budget must be { perMinute, perDay }');
  if (raw.ask !== undefined && typeof raw.ask !== 'function')
    read.problems.push('ask must be a function');
  const settings: Settings = {
    minReports: read.count('minReports', raw.minReports, 3),
    windowMs: read.duration('window', raw.window, '5m'),
    holdMs: read.duration('hold', raw.hold, '10m'),
    timeoutMs: read.duration('timeout', raw.timeout, '20s'),
    perMinute: read.count('budget.perMinute', budget.perMinute, 10),
    perDay: read.count('budget.perDay', budget.perDay, 500),
    wait: raw.wait,
  };
  refuseConfig('Invalid judge options', read.problems);
  return settings;
}
