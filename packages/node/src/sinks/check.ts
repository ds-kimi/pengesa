import {
  blockedError,
  type Candidate,
  type Finding,
  type Level,
  type SinkMatch,
} from '@pengesa/core';
import { currentContext, type RequestContext } from '../context/context.ts';
import { type Argument, compare } from '../context/past/compare.ts';
import { countNoContext, markSeen } from '../runtime/hooks.ts';
import { getRuntime } from '../runtime/runtime.ts';
import { deniedUser } from '../user/deny.ts';
import { reportSinkMatch } from './report.ts';
import { reportUntracked } from './untracked.ts';

/** What a sink hook found in the call it is about to let through. */
export interface SinkVerdict {
  rule: { id: string; level: Level };
  match: SinkMatch;
  /** Reported and never blocked: the check cannot tell it from what the application does. */
  unsure?: boolean;
}

export interface SinkCheck {
  /** Name of the hook, as shown in the hook report. */
  hook: string;
  /** Set when the hook has already counted this call itself. */
  counted?: boolean;
  /** The call in a few words, for the event: "a command ran (child_process)". */
  what: string;
  /**
   * What the values of a request are looked for in, so that one with more of
   * them than are kept can be compared in full. Absent for a check by name.
   */
  argument?: Argument;
  detect(context: RequestContext, candidates: readonly Candidate[]): SinkVerdict | undefined;
}

function inspect(check: SinkCheck, context: RequestContext | undefined): Finding | undefined {
  if (!check.counted) markSeen(check.hook);
  const runtime = getRuntime();
  if (!runtime || runtime.config.mode === 'off') return undefined;
  if (!context) {
    countNoContext();
    return undefined;
  }
  const denied = deniedUser(runtime, context);
  if (denied?.action === 'block') return denied;
  const { found, looked } = compare(context, check.argument, (candidates) =>
    check.detect(context, candidates),
  );
  if (!found) return reportUntracked(runtime, context, check.what, looked);
  const { reason, candidate } = found.match;
  const { source, key, original: value } = candidate;
  const match = { reason: `${reason} (${check.hook})`, source, key, value };
  return reportSinkMatch(runtime, context, found.rule, match, found.unsure);
}

/**
 * Runs the check of one sink call for the request `context` belongs to.
 * Returns the error to raise instead of making the call when it must be
 * blocked, else undefined. Without a context nothing is checked, and an
 * internal failure lets the call through.
 */
export function checkSinkIn(
  context: RequestContext | undefined,
  check: SinkCheck,
): Error | undefined {
  let blocked: Finding | undefined;
  try {
    blocked = inspect(check, context);
  } catch (error) {
    getRuntime()?.onError(error);
  }
  return blocked ? blockedError(blocked.ruleId, blocked.reason) : undefined;
}

/** `checkSinkIn` for the request being served where the call is made. */
export function checkSink(check: SinkCheck): Error | undefined {
  return checkSinkIn(currentContext(), check);
}
