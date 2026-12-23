import type { IncomingMessage, ServerResponse } from 'node:http';
import { bindEvents } from '../context/bind.ts';
import { createContext, type RequestContext, runWithContext } from '../context/context.ts';
import { getRuntime } from '../runtime/runtime.ts';
import { noteRequest, watchRoute } from '../runtime/traffic.ts';
import { compatContext } from './layer/compat.ts';
import { captureBody, inspectThenEmit } from './layer/inspect.ts';
import { tellLeft } from './layer/leave.ts';
import { type BlockCause, respondBlocked } from './respond.ts';

/** The requests being served, by what Node made for them. */
const served = new WeakMap<IncomingMessage, RequestContext>();

/**
 * The context a request already has. An application hands one on with
 * `other.emit('request', req, res)`, from `checkContinue` for one: looked at
 * again, it would count twice against every limit.
 */
function sharedContext(req: IncomingMessage, res: ServerResponse): RequestContext | undefined {
  const known = served.get(req);
  return known?.res === res ? known : compatContext(req, res);
}

function openContext(req: IncomingMessage, res: ServerResponse): RequestContext {
  const context = createContext(req, res);
  served.set(req, context);
  noteRequest(req.headers);
  watchRoute(context);
  return context;
}

/**
 * Called for every `request` event of a Node HTTP server, before the
 * framework. Starts the request context, captures the body as it is read,
 * and runs the request layer. Any failure here lets the request through.
 * Adapters call it too, for a request dispatch did not see; `onBlocked`
 * tells them the 403 was written and `emit` will not be called.
 */
export function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  emit: () => boolean,
  onBlocked?: () => void,
): boolean {
  let context: RequestContext | undefined;
  let shared: RequestContext | undefined;
  const runtime = getRuntime();
  const looks = runtime !== undefined && runtime.config.mode !== 'off';
  const respond = (cause: BlockCause | undefined) =>
    context !== undefined && respondBlocked(context, cause);
  try {
    if (looks) shared = sharedContext(req, res);
    if (looks && !shared) {
      context = openContext(req, res);
      captureBody(runtime, context, req, respond, res);
      bindEvents(req, context);
      bindEvents(res, context);
    }
  } catch (error) {
    runtime?.onError(error);
    context = undefined;
  }
  if (shared) return runWithContext(shared, emit);
  if (!runtime || !context) return emit();
  const handOver = runtime.inspectsRequests ? tellLeft([req, res], emit) : emit;
  return inspectThenEmit(runtime, context, handOver, respond, onBlocked);
}
