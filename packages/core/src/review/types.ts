import type { SecurityEvent } from '../events/event.ts';

/** What a reviewer may do, handed to it when pengesa starts. */
export interface ReviewHost {
  /**
   * Has the client of `event` refused for `ms` milliseconds under
   * `judge.hold`, or only reported when that rule does not block. `reason`
   * goes into the event that says so.
   */
  hold(event: SecurityEvent, ms: number, reason: string): void;
  onError(error: unknown): void;
  /** Wall clock, in ms. */
  now(): number;
}

/** Routes on which a reported request waits for the verdict before the handler runs. */
export interface ReviewWait {
  /** Path patterns, with an optional method: `'POST /transfer'`. */
  routes: readonly string[];
  /** After this long the request goes on without a verdict. */
  timeoutMs: number;
}

/**
 * Looks at what the rules reported and did not block, and may have a client
 * held. pengesa never makes one: the application passes it in
 * (`pengesa/judge` has the one that asks a language model). It only hears
 * about reported requests, so a request nobody reported costs nothing.
 */
export interface Reviewer {
  readonly name: string;
  readonly wait?: ReviewWait | undefined;
  /** Called once, before any event. */
  start(host: ReviewHost): void;
  /** One reported event of `client`. Must return at once. */
  observe(client: string, event: SecurityEvent): void;
  /** Settles once what `client` did so far has a verdict, or none can be had. */
  decide(client: string): Promise<void>;
}
