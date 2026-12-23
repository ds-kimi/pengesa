import {
  clientIp,
  createEvent,
  decide,
  emitEvent,
  type Finding,
  isSkipped,
  type RuleMatch,
  toFinding,
} from '@pengesa/core';
import { requestOf } from '../context/candidates.ts';
import type { RequestContext } from '../context/context.ts';
import { quietStore } from '../detectors/quiet.ts';
import { respondBlocked } from '../dispatch/respond.ts';
import type { Runtime } from '../runtime/runtime.ts';
import { callerOf } from './place/caller.ts';

/** The finding with the line that made the call, when that can be told. */
function placed(runtime: Runtime, finding: Finding): Finding {
  try {
    // The maps and files it reads are not calls of the application.
    return { ...finding, ...quietStore().run(true, callerOf) };
  } catch (error) {
    runtime.onError(error);
    return finding;
  }
}

/**
 * Turns a match at a sink into what the configuration says: nothing (rule
 * off or request on the allow list), a reported flag, or a block. A block
 * also answers 403 when the response has not started. Returns the finding
 * only when the dangerous call must not happen. `flagOnly` reports a match
 * the check is unsure of without ever blocking it; `isCall` is false for a
 * match that is about a request or a person, which no line made.
 */
export function reportSinkMatch(
  runtime: Runtime,
  context: RequestContext,
  rule: { id: string; level: Finding['level'] },
  match: RuleMatch,
  flagOnly = false,
  isCall = true,
): Finding | undefined {
  const request = requestOf(context);
  const ip = clientIp(request, runtime.config.trustProxy);
  // A job has a name, not a path: an allow entry is for HTTP routes only.
  const skips = context.job === undefined && runtime.allow(request, ip);
  if (skips && isSkipped(skips, rule.id)) return undefined;
  const found = toFinding(runtime.config, rule, match);
  if (!found) return undefined;
  const settled: Finding = flagOnly ? { ...found, action: 'flag', wouldBlock: false } : found;
  const finding = isCall ? placed(runtime, settled) : settled;
  const event = createEvent(
    decide([finding], { ip, user: context.user?.id }),
    request,
    runtime.config.mode,
  );
  void emitEvent(runtime.sinks, event, (sink, error) =>
    runtime.onError(new Error(`sink ${sink}: ${String(error)}`)),
  );
  if (finding.action !== 'block') return undefined;
  respondBlocked(context, finding);
  return finding;
}
