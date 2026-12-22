import type { Writable } from 'node:stream';
import { hasBody, tapBody } from '../../context/capture/body.ts';
import { type RequestContext, runWithContext } from '../../context/context.ts';
import { awaitBody, detectRequest, isRefused } from '../../detectors/request.ts';
import { verdictFor } from '../../review/wait.ts';
import type { Runtime } from '../../runtime/runtime.ts';
import { watchFailures } from '../../user/failures.ts';
import type { BlockCause } from '../respond.ts';

/** Answers a block; false when it could not, and the request goes on. */
type Respond = (cause: BlockCause | undefined) => boolean;

/** Hands the request to the server, unless a detector refused it. */
export function emitUnlessRefused(
  runtime: Runtime,
  context: RequestContext,
  emit: () => boolean,
  respond: Respond,
  onBlocked?: () => void,
): boolean {
  if (isRefused(runtime, context, respond)) {
    onBlocked?.();
    return true;
  }
  const verdict = verdictFor(runtime, context);
  if (!verdict) return runWithContext(context, emit);
  void verdict.then((held) => {
    if (held && respond(held)) onBlocked?.();
    else runWithContext(context, emit);
  });
  return true;
}

/**
 * Runs the request layer, then hands the request to the server, or calls
 * `respond` to answer the block (false when it could not, and the request goes on).
 */
export function inspectThenEmit(
  runtime: Runtime,
  context: RequestContext,
  emit: () => boolean,
  respond: Respond,
  onBlocked?: () => void,
): boolean {
  if (!runtime.inspectsRequests)
    return emitUnlessRefused(runtime, context, emit, respond, onBlocked);
  const proceed = () => {
    watchFailures(runtime, context);
    emitUnlessRefused(runtime, context, emit, respond, onBlocked);
  };
  runtime.engine.inspect(context.head, ['request']).then((decision) => {
    if (decision.action === 'flag') context.reported = true;
    if (decision.action !== 'block' || !respond(decision.blockedBy)) return proceed();
    onBlocked?.();
  }, proceed);
  return true;
}

/**
 * Captures the body as it is read, and has the application's `request`
 * detectors run when it is complete. A handler that never reads it would
 * keep them waiting: they then run once `answer` is sent, to report only.
 */
export function captureBody(
  runtime: Runtime,
  context: RequestContext,
  source: Parameters<typeof tapBody>[0],
  respond: Respond,
  answer: Writable,
): void {
  const onEnd = hasBody(source) ? awaitBody(runtime, context, respond) : undefined;
  if (onEnd) answer.once('finish', () => detectRequest(runtime, context, true));
  tapBody(source, context.body, runtime.config.maxBodyBytes, onEnd);
}
