import type { ServerResponse } from 'node:http';
import type { ServerHttp2Stream } from 'node:http2';
import { hasBody, tapBody } from '../../context/capture/body.ts';
import { type RequestContext, runWithContext } from '../../context/context.ts';
import { awaitBody, detectRequest, isRefused } from '../../detectors/request.ts';
import { detectedOf } from '../../detectors/state.ts';
import type { Runtime } from '../../runtime/runtime.ts';
import { watchFailures } from '../../user/failures.ts';
import type { BlockCause } from '../respond.ts';
import { beforeAnswer } from './answer.ts';

/** Answers a block; false when it could not, and the request goes on. */
export type Respond = (cause: BlockCause | undefined) => boolean;

/** Hands the request to the server, unless a detector refused it. */
export function emitUnlessRefused(
  runtime: Runtime,
  context: RequestContext,
  emit: () => boolean,
  respond: Respond,
  onBlocked?: () => void,
): boolean {
  if (!isRefused(runtime, context, respond)) return runWithContext(context, emit);
  onBlocked?.();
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
    watchFailures(runtime, context.res, () => context);
    emitUnlessRefused(runtime, context, emit, respond, onBlocked);
  };
  runtime.engine.inspect(context.head, ['request']).then((decision) => {
    let answered = false;
    try {
      answered = decision.action === 'block' && respond(decision.blockedBy);
    } catch (error) {
      // Nobody awaits this promise: a throw would end the process.
      runtime.onError(error);
    }
    if (!answered) return proceed();
    onBlocked?.();
  }, proceed);
  return true;
}

/**
 * Captures the body as it is read, and has the application's `request`
 * detectors run when it is complete. A handler that never reads it would
 * keep them waiting, and any client can add a body: they then run when the
 * handler begins to answer. A client that leaves first is still reported.
 */
export function captureBody(
  runtime: Runtime,
  context: RequestContext,
  source: Parameters<typeof tapBody>[0],
  respond: Respond,
  answer: ServerResponse | ServerHttp2Stream,
): void {
  const onEnd = hasBody(source) ? awaitBody(runtime, context, respond) : undefined;
  if (onEnd) {
    let asked = false;
    const decide = () => {
      // Already refused, or asked by the call below this one: pengesa's own answer begins.
      if (asked || context.refused) return false;
      asked = true;
      onEnd();
      return Boolean(context.refused);
    };
    detectedOf(context).beforeAnswer = decide;
    beforeAnswer(answer, decide);
    answer.once('close', () => detectRequest(runtime, context, true));
  }
  tapBody(source, context.body, runtime.config.maxBodyBytes, onEnd);
}
