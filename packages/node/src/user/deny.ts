import { blockedError, ENGINE_RULES, type Finding } from '@pengesa/core';
import type { RequestContext } from '../context/context.ts';
import { isQuiet } from '../detectors/quiet.ts';
import { getRuntime, type Runtime } from '../runtime/runtime.ts';
import { reportSinkMatch } from '../sinks/report.ts';

/**
 * The `user.deny` finding when the user of `context` is on `deny.users`.
 * Reported once per request and user; every later call gets the same
 * answer, so one denied request does not send an event per sink.
 */
export function deniedUser(runtime: Runtime, context: RequestContext): Finding | undefined {
  const id = context.user?.id;
  if (id === undefined || !runtime.config.denyUsers.includes(id)) return undefined;
  if (context.userChecked !== id) {
    context.userChecked = id;
    context.userDenied = reportSinkMatch(
      runtime,
      context,
      ENGINE_RULES.userDeny,
      { reason: 'user is on the deny list', value: id },
      false,
      false,
    );
    // Named in a WebSocket message, the user stays for the next ones: so does the answer.
    const { handshake, userChecked, userDenied } = context;
    if (handshake?.user?.id === id) Object.assign(handshake, { userChecked, userDenied });
  }
  return context.userDenied;
}

/**
 * The error for a call of a user who is refused, for a hook that looks at few
 * of its calls: one that catches what `setUser` threw goes on, and makes them all.
 */
export function refusedUser(context: RequestContext): Error | undefined {
  const runtime = getRuntime();
  if (!context.user || !runtime || runtime.config.mode === 'off' || isQuiet()) return undefined;
  try {
    const denied = deniedUser(runtime, context);
    return denied?.action === 'block' ? blockedError(denied.ruleId, denied.reason) : undefined;
  } catch (error) {
    runtime.onError(error);
    return undefined;
  }
}
