import type { IncomingHttpHeaders } from 'node:http';
import type { ServerHttp2Stream } from 'node:http2';
import { bindEvents } from '../context/bind.ts';
import type { RequestContext } from '../context/context.ts';
import { getRuntime } from '../runtime/runtime.ts';
import { noteRequest } from '../runtime/traffic.ts';
import { watchFileAnswers } from '../sinks/fs/http2/answer.ts';
import { watchFailures } from '../user/failures.ts';
import { keepContext, latestContext, respondOn } from './layer/compat.ts';
import { captureBody, inspectThenEmit } from './layer/inspect.ts';
import { holdErrors, tellLeft } from './layer/leave.ts';
import type { BlockCause } from './respond.ts';

function streamContext(stream: ServerHttp2Stream, headers: IncomingHttpHeaders): RequestContext {
  const socket = stream.session?.socket;
  const head = {
    method: String(headers[':method'] ?? 'GET'),
    url: String(headers[':path'] ?? '/'),
    headers,
    socketIp: socket?.remoteAddress,
  };
  const local = { address: socket?.localAddress, port: socket?.localPort };
  const body = { chunks: [], bytes: 0, truncated: false };
  return { head, res: undefined, local, body, ended: () => stream.writableEnded };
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
  const respond = (cause: BlockCause | undefined) =>
    context !== undefined && respondOn(stream, context, cause);
  try {
    if (runtime && runtime.config.mode !== 'off') {
      const fields = (headers ?? {}) as IncomingHttpHeaders;
      context = streamContext(stream, fields);
      noteRequest(fields);
      captureBody(runtime, context, stream, respond, stream);
      bindEvents(stream, context);
      keepContext(stream, context);
      watchFileAnswers(stream);
      const started = context;
      watchFailures(runtime, stream, () => latestContext(stream, started));
    }
  } catch (error) {
    runtime?.onError(error);
    context = undefined;
  }
  if (!runtime || !context) return emit();
  const handOver = runtime.inspectsRequests ? holdErrors(stream, tellLeft([stream], emit)) : emit;
  return inspectThenEmit(runtime, context, handOver, respond);
}
