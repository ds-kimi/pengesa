import type { Level, RateLimitRetry, RuleMatch } from '@pengesa/core';

/** Header lookup by lowercase name. */
export interface HeaderReader {
  get(name: string): string | null | undefined;
}

/** What a guard knows about the call it is checking. */
export interface GuardSession {
  headers: HeaderReader;
  /** Client address under the configured proxy trust, when known. */
  ip: string | undefined;
  /**
   * Reports a finding of a guard check under the configuration: allow list,
   * rule settings, mode and kill switch. True when the call must stop.
   */
  report(rule: { id: string; level: Level }, match: RuleMatch): boolean;
  /** Where a failure of pengesa goes: the call runs all the same. */
  onError?(error: unknown): void;
  /** Names the user of the call (Node only); throws when `deny.users` blocks it. */
  setUser?(id: string | number): Promise<void>;
}

/** How the guards reach the request, which differs between runtimes. */
export interface Scope {
  /**
   * Runs `fn` for a route handler's request. When pengesa has not seen the
   * request yet, the request layer runs first; a block is returned as a
   * `Response` and `fn` is not called.
   */
  route<T>(request: Request, fn: (session: GuardSession) => Promise<T>): Promise<T | Response>;
  /** Runs `fn` for a server action called with `args`. */
  action<T>(args: readonly unknown[], fn: (session: GuardSession) => Promise<T>): Promise<T>;
  /** The answer to a request blocked at a sink inside `route`. */
  blocked(request: Request, ruleId: string | undefined, retry?: RateLimitRetry): Response;
}
