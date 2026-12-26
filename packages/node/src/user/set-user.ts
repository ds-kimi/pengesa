import { blockedError, count } from '@pengesa/core';
import { currentContext, type RequestContext } from '../context/context.ts';
import { respondBlocked } from '../dispatch/respond.ts';
import { getRuntime, type Runtime, state } from '../runtime/runtime.ts';
import { deniedUser } from './deny.ts';
import { idText, keepIdentity, sayUnusable } from './identity.ts';

/** The user an application names; only `id` is kept and reported. */
export interface PengesaUser {
  id: string | number | bigint;
}

/** Counts the rate limits keyed by user; a block answers 429 on the response. */
async function countUser(runtime: Runtime, context: RequestContext, id: string): Promise<void> {
  if (!runtime.config.rateLimits.some((limit) => limit.key === 'user')) return;
  try {
    const decision = await runtime.engine.inspectUser(context.head, id);
    if (decision.action === 'block') respondBlocked(context, decision.blockedBy);
  } catch (error) {
    runtime.onError(error);
  }
}

/**
 * Attaches a user to the request being served (Node only), after your auth
 * code knows who is calling. Events then carry `user.id`; `deny.users` and
 * rate limits with `key: 'user'` apply from here on. Outside a request it
 * does nothing. Throws `PENGESA_BLOCKED` at once when the user is on
 * `deny.users` and `user.deny` blocks. The promise, which never rejects,
 * settles once the user's rate limits are counted; await it before
 * answering, or a 429 cannot replace a response already sent.
 */
export function setUser(user: PengesaUser): Promise<void> {
  const runtime = getRuntime();
  const context = currentContext();
  if (!runtime || !context || runtime.config.mode === 'off') return Promise.resolve();
  const id = idText(user?.id);
  if (id === undefined) {
    // Nobody is signed in: `setUser({ id: session?.userId })` says so.
    if (user?.id) sayUnusable(runtime, 'setUser', user.id);
    return Promise.resolve();
  }
  keepIdentity(context, { user: { id } });
  count(state(), 'user.named');
  const denied = deniedUser(runtime, context);
  if (denied?.action === 'block') throw blockedError(denied.ruleId, denied.reason);
  if (denied) return Promise.resolve();
  // Named by a middleware and by a guard, a user made one request, not two.
  if (context.userCounted?.id !== id)
    context.userCounted = { id, done: countUser(runtime, context, id) };
  return context.userCounted.done;
}
