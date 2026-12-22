import {
  clientIp,
  createEvent,
  decide,
  emitEvent,
  type Finding,
  isSkipped,
  pathReadings,
  type RuleMatch,
  toFinding,
} from '@pengesa/core';
import { requestOf } from '../context/candidates.ts';
import type { RequestContext } from '../context/context.ts';
import { respondBlocked } from '../dispatch/respond.ts';
import type { Runtime } from '../runtime/runtime.ts';

/**
 * Turns a match at a sink into what the configuration says: nothing (rule
 * off or request on the allow list), a reported flag, or a block. A block
 * also answers 403 when the response has not started. Returns the finding
 * only when the dangerous call must not happen. `flagOnly` reports a match
 * the check is unsure of without ever blocking it.
 */
export function reportSinkMatch(
  runtime: Runtime,
  context: RequestContext,
  rule: { id: string; level: Finding['level'] },
  match: RuleMatch,
  flagOnly = false,
): Finding | undefined {
  const request = requestOf(context);
  const ip = clientIp(request, runtime.config.trustProxy);
  // A job has a name, not a path: an allow entry is for HTTP routes only.
  const skips = context.job === undefined && runtime.allow(pathReadings(request.rawPath), ip);
  if (skips && isSkipped(skips, rule.id)) return undefined;
  const found = toFinding(runtime.config, rule, match);
  if (!found) return undefined;
  const finding: Finding = flagOnly ? { ...found, action: 'flag', wouldBlock: false } : found;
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
