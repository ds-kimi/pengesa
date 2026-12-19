import type { IncomingMessage, ServerResponse } from 'node:http';
import { tapBody } from '../context/body.ts';
import { createContext, type RequestContext, runWithContext } from '../context/context.ts';
import { getRuntime, type Runtime } from '../runtime/runtime.ts';
import { noteRequest } from '../runtime/traffic.ts';
import { respondBlocked } from './respond.ts';

/** Runs the request layer, then hands the request to the server or answers 403. */
function inspectThenEmit(runtime: Runtime, context: RequestContext, emit: () => boolean): void {
  const proceed = () => {
    runWithContext(context, emit);
  };
  runtime.engine.inspect(context.head, ['request']).then((decision) => {
    if (decision.action !== 'block' || !respondBlocked(context, decision.blockedBy?.ruleId))
      proceed();
  }, proceed);
}

/**
 * Called for every `request` event of a Node HTTP server, before the
 * framework. Starts the request context, captures the body as it is read,
 * and runs the request layer. Any failure here lets the request through.
 */
export function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  emit: () => boolean,
): boolean {
  let context: RequestContext | undefined;
  const runtime = getRuntime();
  try {
    if (runtime && runtime.config.mode !== 'off') {
      context = createContext(req, res);
      noteRequest(req.headers);
      tapBody(req, context.body, runtime.config.maxBodyBytes);
    }
  } catch (error) {
    runtime?.onError(error);
    context = undefined;
  }
  if (!runtime || !context) return emit();
  if (!runtime.inspectsRequests) return runWithContext(context, emit);
  inspectThenEmit(runtime, context, emit);
  return true;
}
