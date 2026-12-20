import { PengesaError } from '../../errors.ts';

/** What a rate-limit refusal tells the client about when to come back. */
export interface RateLimitRetry {
  /** Requests allowed per window. */
  limit: number;
  windowMs: number;
  /** Milliseconds until the window frees a slot. */
  resetMs: number;
}

/**
 * `Retry-After` and the IETF draft `RateLimit` / `RateLimit-Policy` headers,
 * in whole seconds. Reset is at least 1: `0` would invite an instant retry.
 */
export function rateLimitHeaders(retry: RateLimitRetry): Record<string, string> {
  const reset = Math.max(1, Math.ceil(retry.resetMs / 1000));
  const window = Math.max(1, Math.ceil(retry.windowMs / 1000));
  return {
    'retry-after': String(reset),
    'ratelimit-policy': `${retry.limit};w=${window}`,
    ratelimit: `limit=${retry.limit}, remaining=0, reset=${reset}`,
  };
}

/** The block a guard throws for a rate limit, carrying `retry` for the answer. */
export function rateLimitedError(ruleId: string, retry: RateLimitRetry): PengesaError {
  const error = new PengesaError(
    'PENGESA_BLOCKED',
    `Blocked by pengesa (${ruleId}): too many calls`,
    ruleId,
  );
  return Object.assign(error, { retry });
}

/** The retry an error carries, read by shape so another bundled copy counts too. */
export function retryOf(error: unknown): RateLimitRetry | undefined {
  const retry = (error as { retry?: Partial<RateLimitRetry> } | null)?.retry;
  if (!retry || typeof retry !== 'object') return undefined;
  const { limit, windowMs, resetMs } = retry;
  if (typeof limit !== 'number' || typeof windowMs !== 'number' || typeof resetMs !== 'number')
    return undefined;
  return { limit, windowMs, resetMs };
}
