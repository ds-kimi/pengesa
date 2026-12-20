import type { IncomingMessage, ServerResponse } from 'node:http';
import { Duplex } from 'node:stream';
import { bindEvents } from '../context/bind.ts';
import { tapBody } from '../context/capture/body.ts';
import { isWebSocket, tapWebSocket } from '../context/capture/websocket/tap.ts';
import { createContext, type RequestContext, runWithContext } from '../context/context.ts';
import { getRuntime, type Runtime } from '../runtime/runtime.ts';
import { noteRequest, watchRoute } from '../runtime/traffic.ts';
import { watchFailures } from '../user/failures.ts';
import { type BlockCause, respondBlocked } from './respond.ts';
import { compatContext } from './stream.ts';

/**
 * Runs the request layer, then hands the request to the server, or calls
 * `respond` to answer the block (false when it could not, and the request goes on).
 */
export function inspectThenEmit(
  runtime: Runtime,
  context: RequestContext,
  emit: () => boolean,
  respond: (cause: BlockCause | undefined) => boolean,
  onBlocked?: () => void,
): void {
  const proceed = () => {
    watchFailures(runtime, context);
    runWithContext(context, emit);
  };
  runtime.engine.inspect(context.head, ['request']).then((decision) => {
    if (decision.action !== 'block' || !respond(decision.blockedBy)) return proceed();
    onBlocked?.();
  }, proceed);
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
  try {
    shared = runtime && runtime.config.mode !== 'off' ? compatContext(req, res) : undefined;
    if (runtime && runtime.config.mode !== 'off' && !shared) {
      context = createContext(req, res);
      noteRequest(req.headers);
      watchRoute(context);
      tapBody(req, context.body, runtime.config.maxBodyBytes);
      bindEvents(req, context);
      bindEvents(res, context);
    }
  } catch (error) {
    runtime?.onError(error);
    context = undefined;
  }
  if (shared) return runWithContext(shared, emit);
  if (!runtime || !context) return emit();
  if (!runtime.inspectsRequests) return runWithContext(context, emit);
  const started = context;
  inspectThenEmit(runtime, context, emit, (cause) => respondBlocked(started, cause), onBlocked);
  return true;
}

/** Binds what comes on the socket after the handshake; failing here costs only that. */
function followSocket(req: IncomingMessage, socket: unknown, context: RequestContext, max: number) {
  if (!(socket instanceof Duplex)) return;
  if (isWebSocket(req)) tapWebSocket(socket, context, max);
  else bindEvents(socket, context);
}

/**
 * Called when a client asks an HTTP server for another protocol (`upgrade`,
 * which is how a WebSocket starts) or for a tunnel (`connect`). There is no
 * response to answer with, so nothing is blocked here: the listener runs
 * inside a context made from the handshake, and the sinks decide. The
 * messages of a WebSocket each get a context with their own values; the
 * listeners of any other socket keep the handshake's, its bytes unread.
 */
export function handleHandshake(
  req: IncomingMessage,
  socket: unknown,
  emit: () => boolean,
): boolean {
  let context: RequestContext | undefined;
  const runtime = getRuntime();
  try {
    if (runtime && runtime.config.mode !== 'off') {
      context = createContext(req);
      noteRequest(req.headers);
      followSocket(req, socket, context, runtime.config.maxBodyBytes);
    }
  } catch (error) {
    runtime?.onError(error);
    context = undefined;
  }
  return context ? runWithContext(context, emit) : emit();
}
