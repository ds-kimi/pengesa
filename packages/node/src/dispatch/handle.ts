import type { IncomingMessage, ServerResponse } from 'node:http';
import { Duplex } from 'node:stream';
import { bindEvents } from '../context/bind.ts';
import { isWebSocket, tapWebSocket } from '../context/capture/websocket/tap.ts';
import { createContext, type RequestContext, runWithContext } from '../context/context.ts';
import { detectRequest } from '../detectors/request.ts';
import { getRuntime } from '../runtime/runtime.ts';
import { noteRequest, watchRoute } from '../runtime/traffic.ts';
import { captureBody, inspectThenEmit } from './layer/inspect.ts';
import { type BlockCause, respondBlocked } from './respond.ts';
import { compatContext } from './stream.ts';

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
  const respond = (cause: BlockCause | undefined) =>
    context !== undefined && respondBlocked(context, cause);
  try {
    shared = runtime && runtime.config.mode !== 'off' ? compatContext(req, res) : undefined;
    if (runtime && runtime.config.mode !== 'off' && !shared) {
      context = createContext(req, res);
      noteRequest(req.headers);
      watchRoute(context);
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
  return inspectThenEmit(runtime, context, emit, respond, onBlocked);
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
      detectRequest(runtime, context, true);
    }
  } catch (error) {
    runtime?.onError(error);
    context = undefined;
  }
  return context ? runWithContext(context, emit) : emit();
}
