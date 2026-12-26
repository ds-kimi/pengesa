import { constants, type ServerHttp2Stream } from 'node:http2';
import { LIMITS, type LingerLimits } from './discard.ts';

/**
 * Reads what is left of the body of a refused HTTP/2 request for nobody.
 * Node keeps what nobody reads, and from 10 MB on it refuses every new stream
 * of the connection: behind a proxy, those are the requests of other clients.
 */
export function discardStream(stream: ServerHttp2Stream, limits: LingerLimits = LIMITS): void {
  if (stream.endAfterHeaders || stream.readableEnded || stream.destroyed) return;
  let left = limits.bytes;
  const close = () => stream.close(constants.NGHTTP2_CANCEL);
  const timers = [limits.totalMs, limits.idleMs].map((ms) => setTimeout(close, ms).unref());
  // Neither the bytes nor an end, as for HTTP/1.1: a handler would take the part it has for the whole.
  stream.push = (chunk: Buffer | null) => {
    left -= chunk?.length ?? 0;
    if (chunk === null) stream.close();
    else if (left < 0) close();
    else timers[1]?.refresh();
    return true;
  };
  stream.once('close', () => timers.forEach(clearTimeout));
  stream.resume();
}
