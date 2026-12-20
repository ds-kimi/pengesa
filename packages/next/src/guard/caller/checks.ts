import { blockedError, ENGINE_RULES, PengesaError, rateLimitedError } from '@pengesa/core';
import type { GuardSession } from '../../scope/types.ts';
import type { GuardLimiter } from './limit.ts';
import { refusedOrigin } from './origin.ts';

export interface CallerChecks {
  /** False skips the origin check, as for a GET that a link may send. Default true. */
  origin?: boolean;
  /** Hosts besides the request's own that may post to this guard. */
  allowedOrigins?: readonly string[] | undefined;
  limiter?: GuardLimiter | undefined;
  auth?: (() => boolean | Promise<boolean>) | undefined;
}

/**
 * Origin, rate limit and `auth`, in that order: a cross-site call is
 * stopped before it costs a counter, and a flood before it reaches the
 * application's own auth code. Throws the refusal.
 */
export async function checkCaller(session: GuardSession, checks: CallerChecks): Promise<void> {
  if (checks.origin !== false && refusedOrigin(session, checks.allowedOrigins))
    throw blockedError(ENGINE_RULES.origin.id, 'request from another site');
  const retry = await checks.limiter?.(session);
  if (retry) throw rateLimitedError(ENGINE_RULES.rateLimit.id, retry);
  if (checks.auth && !(await checks.auth()))
    throw new PengesaError('PENGESA_UNAUTHORIZED', 'Refused by the auth check of the guard');
}
