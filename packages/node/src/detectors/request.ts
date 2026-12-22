import { createBudget, type Finding, runDetectors } from '@pengesa/core';
import type { RequestContext } from '../context/context.ts';
import type { BlockCause } from '../dispatch/respond.ts';
import type { Runtime } from '../runtime/runtime.ts';
import { reportHit, subjectOf } from './call.ts';
import { detectedOf } from './state.ts';

/** Answers the client; false when it is too late to. */
type Respond = (cause: BlockCause) => boolean;

/**
 * Runs the `request` detectors, once per request and not before its body
 * has arrived. Returns the finding that refuses the request; every later
 * dangerous call of the request is then refused too. `late` reports only:
 * the answer has been sent, or there is none to send. Never throws.
 */
export function detectRequest(
  runtime: Runtime,
  context: RequestContext,
  late = false,
): Finding | undefined {
  const { detectors, config } = runtime;
  if (!detectors?.has('request')) return undefined;
  const detected = detectedOf(context);
  if (detected.done || (detected.waiting && !late)) return detected.refused;
  detected.done = true;
  try {
    const budget = createBudget(config.timeBudgetMs);
    const report = (hit: Parameters<typeof reportHit>[2]) =>
      reportHit(runtime, context, late ? { ...hit, unsure: true } : hit, '');
    const subject = subjectOf(runtime, context);
    detected.refused = runDetectors(detectors, 'request', undefined, subject, report, budget);
  } catch (error) {
    runtime.onError(error);
  }
  return detected.refused;
}

/** True when a detector refused the request and the client has its answer. */
export function isRefused(runtime: Runtime, context: RequestContext, respond: Respond): boolean {
  const found = detectRequest(runtime, context);
  return found !== undefined && (context.refused === true || respond(found));
}

/**
 * Follows a request whose body is still to come. Returns what to call when
 * it has arrived, or undefined when no detector waits for it. A handler
 * that has started by then finds its response sent and its calls refused.
 */
export function awaitBody(
  runtime: Runtime,
  context: RequestContext,
  respond: Respond,
): (() => void) | undefined {
  if (!runtime.detectors?.has('request')) return undefined;
  const detected = detectedOf(context);
  detected.waiting = true;
  return () => {
    detected.waiting = false;
    isRefused(runtime, context, respond);
  };
}
