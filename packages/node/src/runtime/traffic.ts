import type { IncomingHttpHeaders } from 'node:http';
import { count } from '@pengesa/core';
import type { RequestContext } from '../context/context.ts';
import { isRecording } from './routes/calls.ts';
import { recordRoute } from './routes/record.ts';
import { getRuntime, state } from './runtime.ts';

/**
 * Counts a request seen at dispatch, and whether it came through a proxy
 * that adds `X-Forwarded-For`. `pengesa doctor` compares the two with
 * `trustProxy`: forwarded traffic with `trustProxy` off means every client
 * shares the proxy's address, so rate limits and IP rules hit everyone.
 */
export function noteRequest(headers: IncomingHttpHeaders): void {
  const shared = state();
  count(shared, 'request.seen');
  if (headers['x-forwarded-for'] !== undefined) count(shared, 'request.forwarded');
}

/**
 * Adds the request to the routes inventory once its response finishes,
 * when the status code and every sink it reached are known. Only where a
 * status file is written: nobody reads it elsewhere, and a client would
 * fill the memory of a server with names of its own.
 */
export function watchRoute(context: RequestContext): void {
  const res = context.res;
  if (!res || !isRecording()) return;
  res.once('finish', () => {
    try {
      recordRoute(context, res.statusCode);
    } catch (error) {
      getRuntime()?.onError(error);
    }
  });
}
