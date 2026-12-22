import {
  actionFor,
  checkReviewer,
  ENGINE_RULES,
  type Engine,
  type EventSink,
  emitEvent,
  matchRoutes,
  type Reviewer,
  refuseConfig,
  type SecurityEvent,
} from '@pengesa/core';
import { apart } from './sink.ts';

/** A reviewer in place. */
export interface Review {
  /** Settles once `client` has a verdict; never rejects. */
  decide(client: string): Promise<void>;
  /** True for a request that waits for the verdict. */
  waits(method: string, path: string): boolean;
  readonly timeoutMs: number;
}

interface Tools {
  now: () => number;
  onError: (error: unknown) => void;
}

/** The event that says a client is held, in the place of the last one it caused. */
function holdEvent(event: SecurityEvent, reason: string, now: number, blocks: boolean) {
  const { id, level } = ENGINE_RULES.hold;
  const finding = { ruleId: id, level, action: 'flag' as const, wouldBlock: blocks, reason };
  return { ...event, time: new Date(now).toISOString(), findings: [finding] };
}

/**
 * Checks and starts the reviewer of the application. Throws
 * `PENGESA_CONFIG` with every problem. With `judge.hold` off it is never
 * started, and hears nothing it could act on.
 */
export function connectReviewer(
  reviewer: Reviewer,
  engine: Engine,
  sinks: readonly EventSink[],
  { now, onError }: Tools,
): Review | undefined {
  refuseConfig('Invalid reviewer', checkReviewer(reviewer));
  const { action, wouldBlock } = actionFor(engine.config, ENGINE_RULES.hold.id, 'preview');
  if (action === 'off') return undefined;
  const hold = (event: SecurityEvent, ms: number, reason: string) => {
    const { ip } = event.request;
    if (ip === undefined || engine.held(ip)) return;
    engine.hold(ip, ms);
    void emitEvent(sinks, holdEvent(event, reason, now(), wouldBlock), (sink, error) =>
      onError(new Error(`sink ${sink}: ${String(error)}`)),
    );
  };
  apart(() => reviewer.start({ hold, onError, now }));
  const { routes = [], timeoutMs = 0 } = reviewer.wait ?? {};
  return {
    decide: (client) => apart(async () => reviewer.decide(client)).catch(onError),
    // Waiting for a verdict that refuses nobody would only slow the request down.
    waits: action === 'block' && routes.length ? matchRoutes(routes) : () => false,
    timeoutMs,
  };
}
