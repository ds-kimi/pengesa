import type { Prompt } from '@pengesa/ai';
import type { ReviewHost } from '@pengesa/core';
import { createBudget } from './memory/budget.ts';
import type { Group } from './memory/groups.ts';
import { judgePrompt, readVerdict } from './model/prompt.ts';
import type { Settings } from './options.ts';

/** One failing model is reported at most this often. */
const REPORT_EVERY_MS = 60_000;

export interface Reviewing {
  ask: (prompt: Prompt) => Promise<string>;
  /** Takes one call from the budget; false when there is none left. */
  take: (now: number, tell: (error: Error) => void) => boolean;
  holdMs: number;
  /** When a failure was last reported. */
  failedAt: number;
}

export function createReviewing(settings: Settings, ask: Reviewing['ask']): Reviewing {
  const { holdMs, perMinute, perDay } = settings;
  const take = createBudget(perMinute, perDay);
  return { ask, take, holdMs, failedAt: Number.NEGATIVE_INFINITY };
}

/** Rule ids and a count only: nothing the client or the model wrote. */
function reasonFor(group: Group): string {
  const rules = group.events.flatMap(({ event }) => event.findings.map((f) => f.ruleId));
  return `a review of ${group.events.length} reported requests from this client says attack (${[...new Set(rules)].join(', ')})`;
}

/** Reads the group with the model and acts on the verdict. Rejects when there is none. */
async function readGroup(reviewing: Reviewing, host: ReviewHost, group: Group): Promise<void> {
  const events = group.events.map(({ event }) => event);
  const last = events.at(-1);
  if (!last || !reviewing.take(host.now(), host.onError)) return;
  const reason = reasonFor(group);
  group.fresh = 0;
  const verdict = readVerdict(await reviewing.ask(judgePrompt(events)));
  if (!verdict) throw new Error('the answer had no verdict');
  // Not an attack so far: it is read again once it has twice as many reports.
  if (verdict !== 'attack') group.needed = events.length;
  else {
    group.events = [];
    group.heldUntil = host.now() + reviewing.holdMs;
    host.hold(last, reviewing.holdMs, reason);
  }
}

/** Reviews a group, one call at a time. Never rejects: without a verdict nothing happens. */
export function review(reviewing: Reviewing, host: ReviewHost, group: Group): Promise<void> {
  group.asking ??= readGroup(reviewing, host, group)
    .catch((error: unknown) => {
      if (host.now() - reviewing.failedAt < REPORT_EVERY_MS) return;
      reviewing.failedAt = host.now();
      const text = error instanceof Error ? error.message : String(error);
      host.onError(new Error(`judge: no verdict, nobody was held: ${text}`));
    })
    .finally(() => {
      group.asking = undefined;
    });
  return group.asking;
}
