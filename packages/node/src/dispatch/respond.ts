import type { ServerResponse } from 'node:http';
import type { ServerHttp2Stream } from 'node:http2';
import type { RequestContext } from '../context/context.ts';
import { answerFor, type BlockCause } from './answer/page.ts';
import { endWith, refuse } from './answer/refuse.ts';
import { makeInert, makeStreamInert } from './inert.ts';
import { readRestFirst } from './layer/socket/linger.ts';
import { discardStream } from './layer/socket/stream.ts';

export type { BlockCause } from './answer/page.ts';

const HOP =
  /^(?:connection|keep-alive|proxy-connection|transfer-encoding|upgrade|http2-settings)$/i;

/**
 * Answers a blocked request and closes the response for good: JSON for API
 * clients, a short page for browsers, 429 with retry headers on a rate limit, or what `blockResponse` chose.
 * Returns false when the response has already started, in which case
 * nothing is written. A client that has left is refused all the same: one
 * that hung up while a shared store was asked would reach the handler past its limit.
 */
export function respondBlocked(context: RequestContext, cause?: BlockCause): boolean {
  const res: ServerResponse | undefined = context.res;
  if (!res || res.headersSent || res.writableEnded) return false;
  const write = () => {
    if (res.destroyed) return;
    const answer = answerFor(context, cause);
    for (const name of res.getHeaderNames()) res.removeHeader(name);
    res.statusCode = answer.status;
    res.setHeader('content-type', answer.contentType);
    res.setHeader('cache-control', 'no-store');
    // HTTP/2 has no such header, and Node warns about it on the console.
    if (!('stream' in res)) {
      res.setHeader('connection', 'close');
      readRestFirst(res.req);
    }
    for (const [name, value] of Object.entries(answer.headers ?? {})) res.setHeader(name, value);
    endWith(res, answer.body);
    makeInert(res);
    if ('stream' in res) discardStream(res.stream as ServerHttp2Stream);
  };
  return refuse(context, write, () => res.req.destroy());
}

/**
 * The same answer on an HTTP/2 stream. False
 * when the stream already answered.
 */
export function respondStreamBlocked(
  stream: ServerHttp2Stream,
  context: RequestContext,
  cause?: BlockCause,
): boolean {
  if (stream.headersSent) return false;
  const write = () => {
    if (stream.destroyed || stream.closed) return;
    const answer = answerFor(context, cause);
    // HTTP/2 has no such headers, and Node throws on them.
    const own = Object.entries(answer.headers ?? {}).filter(([name]) => !HOP.test(name));
    stream.respond({
      'content-type': answer.contentType,
      'cache-control': 'no-store',
      ...Object.fromEntries(own),
      ':status': answer.status,
    });
    stream.end(answer.body);
    makeStreamInert(stream);
    discardStream(stream);
  };
  return refuse(context, write, () => stream.destroy());
}
