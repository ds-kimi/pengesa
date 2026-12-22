import type { Prompt } from '@pengesa/ai';
import { EVENT_SCHEMA, type Reviewer, type ReviewHost, type SecurityEvent } from '@pengesa/core';
import { type JudgeOptions, judge } from '../src/index.ts';

export function reported(value: string, ip = '203.0.113.7'): SecurityEvent {
  return {
    schema: EVENT_SCHEMA,
    engine: '0.0.0',
    time: '2026-12-22T10:00:00.000Z',
    type: 'flag',
    mode: 'block',
    request: { method: 'GET', path: '/search', ip },
    findings: [
      {
        ruleId: 'app.search',
        level: 'preview',
        action: 'flag',
        wouldBlock: false,
        reason: 'odd search',
        source: 'query',
        key: 'q',
        value,
      },
    ],
  };
}

export const answer = (verdict: string): string => JSON.stringify({ why: 'because', verdict });

export interface Setup {
  reviewer: Reviewer;
  prompts: Prompt[];
  holds: { event: SecurityEvent; ms: number; reason: string }[];
  errors: string[];
  clock: { now: number };
  /** Reports `count` requests of `client` and lets the review finish. */
  report(count: number, client?: string, value?: string): Promise<void>;
}

/** A judge whose model is `reply`, on a clock the test moves. */
export function setup(
  options: JudgeOptions = {},
  reply: () => Promise<string> | string = () => answer('attack'),
): Setup {
  const prompts: Prompt[] = [];
  const holds: Setup['holds'] = [];
  const errors: string[] = [];
  const clock = { now: 1_000_000 };
  const reviewer = judge({
    ask: async (prompt) => {
      prompts.push(prompt);
      return reply();
    },
    ...options,
  });
  const host: ReviewHost = {
    hold: (event, ms, reason) => void holds.push({ event, ms, reason }),
    onError: (error) => void errors.push((error as Error).message),
    now: () => clock.now,
  };
  reviewer.start(host);
  const report = async (count: number, client = '203.0.113.7', value = 'x') => {
    for (let i = 0; i < count; i++) reviewer.observe(client, reported(value, client));
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { reviewer, prompts, holds, errors, clock, report };
}
