import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import type { ServerHttp2Stream } from 'node:http2';
import { bindEvents } from '../context/bind.ts';
import { tapBody } from '../context/capture/body.ts';
import { type RequestContext, runWithContext } from '../context/context.ts';
import { getRuntime } from '../runtime/runtime.ts';
import { noteRequest } from '../runtime/traffic.ts';
import { inspectThenEmit } from './handle.ts';
import { respondStreamBlocked } from './respond.ts';

// A compatibility server (`http2.createServer(handler)`) answers each
// stream by emitting `request` from its own `stream` listener. That request
// is the stream's: it is not counted, captured or judged a second time.
const contexts = new WeakMap<object, RequestContext>();

function streamContext(stream: ServerHttp2Stream, headers: IncomingHttpHeaders): RequestContext {
  const socket = stream.session?.socket;
  const head = {
    method: String(headers[':method'] ?? 'GET'),
    url: String(headers[':path'] ?? '/'),
    headers,
    socketIp: socket?.remoteAddress,
  };
  const local = { address: socket?.localAddress, port: socket?.localPort };
  return { head, res: undefined, local, body: { chunks: [], bytes: 0, truncated: false } };
}

/**
 * Called for every `stream` event of an HTTP/2 server, the API that raw h2
 * servers and gRPC use instead of `request`. Starts a context from the
 * pseudo-headers, captures the body from the stream, and runs the request
 * layer, which answers `:status 403` on a stream it blocks.
 */
export function handleStream(
  stream: ServerHttp2Stream,
  headers: unknown,
  emit: () => boolean,
): boolean {
  let context: RequestContext | undefined;
  const runtime = getRuntime();
  try {
    if (runtime && runtime.config.mode !== 'off') {
      const fields = (headers ?? {}) as IncomingHttpHeaders;
      context = streamContext(stream, fields);
      noteRequest(fields);
      tapBody(stream, context.body, runtime.config.maxBodyBytes);
      bindEvents(stream, context);
      contexts.set(stream, context);
    }
  } catch (error) {
    runtime?.onError(error);
    context = undefined;
  }
  if (!runtime || !context) return emit();
  if (!runtime.inspectsRequests) return runWithContext(context, emit);
  const started = context;
  inspectThenEmit(runtime, context, emit, (ruleId) =>
    respondStreamBlocked(stream, started, ruleId),
  );
  return true;
}

/**
 * The context for a compatibility `request` whose stream already has one:
 * the same request, body and all, with the response objects the handler
 * holds. Undefined for any other request.
 */
export function compatContext(
  req: IncomingMessage,
  res: ServerResponse,
): RequestContext | undefined {
  const stream = (req as { stream?: object }).stream;
  const started = stream && contexts.get(stream);
  if (!started) return undefined;
  const context: RequestContext = { ...started, res, incoming: req };
  bindEvents(req, context);
  bindEvents(res, context);
  return context;
}
