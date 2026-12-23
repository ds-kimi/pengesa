import type { IncomingMessage, ServerResponse } from 'node:http';
import { Duplex } from 'node:stream';
import { bindEvents } from '../../context/bind.ts';
import { tapBody } from '../../context/capture/body.ts';
import { isWebSocket, tapWebSocket } from '../../context/capture/websocket/tap.ts';
import { createContext, type RequestContext } from '../../context/context.ts';
import { getRuntime } from '../../runtime/runtime.ts';
import { noteRequest } from '../../runtime/traffic.ts';
import { handleRequest } from '../handle.ts';
import type { BlockCause } from '../respond.ts';
import { inspectThenEmit } from './inspect.ts';
import { handOver, refuseSocket } from './socket/refuse.ts';

/** Binds what comes on the socket after the handshake, and a body, which recent versions of Node read. */
function followSocket(req: IncomingMessage, socket: Duplex, context: RequestContext, max: number) {
  tapBody(req, context.body, max);
  bindEvents(req, context);
  if (isWebSocket(req)) tapWebSocket(socket, context, max);
  else bindEvents(socket, context);
}

/**
 * Called when a client asks an HTTP server for another protocol (`upgrade`,
 * which is how a WebSocket starts) or for a tunnel (`connect`). Runs the
 * request layer, so that a deny list or a limit on a path holds for its
 * sockets too, then the listener inside a context made from the handshake.
 * The messages of a WebSocket each get a context with their own values; the
 * listeners of any other socket keep the handshake's, its bytes unread.
 */
export function handleHandshake(
  req: IncomingMessage,
  socket: unknown,
  emit: () => boolean,
): boolean {
  // HTTP/2's compatibility API gives `connect` a response instead.
  if (!(socket instanceof Duplex)) return handleRequest(req, socket as ServerResponse, emit);
  let context: RequestContext | undefined;
  const runtime = getRuntime();
  const respond = (cause: BlockCause | undefined) =>
    context !== undefined && refuseSocket(socket, context, cause);
  try {
    if (runtime && runtime.config.mode !== 'off') {
      context = { ...createContext(req), ended: () => socket.destroyed };
      noteRequest(req.headers);
      followSocket(req, socket, context, runtime.config.maxBodyBytes);
    }
  } catch (error) {
    runtime?.onError(error);
    context = undefined;
  }
  if (!runtime || !context) return emit();
  return inspectThenEmit(runtime, context, handOver(socket, emit), respond);
}
