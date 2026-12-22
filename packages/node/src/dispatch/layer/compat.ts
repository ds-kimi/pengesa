import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ServerHttp2Stream } from 'node:http2';
import { bindEvents } from '../../context/bind.ts';
import type { RequestContext } from '../../context/context.ts';
import { type BlockCause, respondBlocked, respondStreamBlocked } from '../respond.ts';
import { beforeAnswer } from './answer.ts';

// A compatibility server (`http2.createServer(handler)`) answers each
// stream by emitting `request` from its own `stream` listener. That request
// is the stream's: it is not counted, captured or judged a second time.
const contexts = new WeakMap<object, RequestContext>();

/** Remembers the context a stream started with. */
export function keepContext(stream: ServerHttp2Stream, context: RequestContext): void {
  contexts.set(stream, context);
}

/** The context of the handler: the compatibility request's once there is one. */
export function latestContext(stream: ServerHttp2Stream, started: RequestContext): RequestContext {
  return contexts.get(stream) ?? started;
}

/**
 * Answers a block on what the handler holds: the response of the
 * compatibility API once there is one, or its next call on it would throw.
 */
export function respondOn(
  stream: ServerHttp2Stream,
  context: RequestContext,
  cause: BlockCause | undefined,
): boolean {
  const latest = latestContext(stream, context);
  const answered = latest.res
    ? respondBlocked(latest, cause)
    : respondStreamBlocked(stream, latest, cause);
  if (answered) context.refused = true;
  return answered;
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
  // What is known at the end of the request, its user for one, is on this one.
  contexts.set(stream, context);
  if (started.detected?.beforeAnswer) beforeAnswer(res, started.detected.beforeAnswer);
  return context;
}
