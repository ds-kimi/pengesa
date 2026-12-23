import {
  blockedError,
  clientIp,
  type DetectorCalls,
  type DetectorHit,
  type DetectorKind,
  type Finding,
  runDetectors,
  type Subject,
} from '@pengesa/core';
import { requestOf } from '../context/candidates.ts';
import type { RequestContext } from '../context/context.ts';
import { getRuntime, type Runtime } from '../runtime/runtime.ts';
import { reportSinkMatch } from '../sinks/report.ts';
import { tenantOf } from '../tenant/set-tenant.ts';
import { isQuiet } from './quiet.ts';
import { answersOf, detectedOf, outside } from './state.ts';

/** Who a context belongs to, as detectors are told. */
export function subjectOf(runtime: Runtime, context: RequestContext): Subject {
  const request = requestOf(context);
  return {
    request,
    job: context.job !== undefined,
    ip: clientIp(request, runtime.config.trustProxy),
    user: context.user?.id,
    tenant: tenantOf(context),
  };
}

/** Reports a hit under the configuration; the finding when the call is refused. */
export function reportHit(
  runtime: Runtime,
  context: RequestContext,
  { rule, match, unsure }: DetectorHit,
  where: string,
): Finding | undefined {
  const reason = where ? `${match.reason} (${where})` : match.reason;
  return reportSinkMatch(runtime, context, rule, { ...match, reason }, unsure, where !== '');
}

/**
 * Runs the application's detectors on a call about to be made. Returns the
 * finding when it must not happen. `callOf` is only called when a detector
 * wants this kind of call. A request a `request` detector refused gets no
 * call through any more. Without a context only `jobs: true` detectors run.
 */
export function detectCall<K extends DetectorKind>(
  context: RequestContext | undefined,
  kind: K,
  hook: string,
  callOf: () => DetectorCalls[K],
): Finding | undefined {
  const runtime = getRuntime();
  if (!runtime?.detectors || runtime.config.mode === 'off' || isQuiet()) return undefined;
  const refused = context && detectedOf(context).refused;
  if (refused || !runtime.detectors.has(kind)) return refused;
  const current = context ?? outside();
  return runDetectors(runtime.detectors, kind, callOf(), subjectOf(runtime, current), (hit) =>
    reportHit(runtime, current, hit, hook),
  );
}

/**
 * `detectCall` for a hook that raises an error. The same `key` is looked at
 * once per request, user and tenant, and gets the same answer again. Never throws.
 */
export function refuseCall<K extends DetectorKind>(
  context: RequestContext | undefined,
  kind: K,
  hook: string,
  callOf: () => DetectorCalls[K],
  key?: string,
): Error | undefined {
  const runtime = getRuntime();
  if (!runtime?.detectors) return undefined;
  try {
    const seen = context && key !== undefined ? answersOf(context).calls : undefined;
    const name = `${kind} ${key}`;
    if (seen?.has(name)) return seen.get(name);
    const found = detectCall(context, kind, hook, callOf);
    const error = found && blockedError(found.ruleId, found.reason);
    if (seen && seen.size < MAX_CALLS) seen.set(name, error);
    return error;
  } catch (error) {
    runtime.onError(error);
    return undefined;
  }
}

/** Calls remembered per request; past that, one may be looked at again. */
const MAX_CALLS = 512;
