import type { IncomingMessage } from 'node:http';
import type { Readable } from 'node:stream';
import type { CapturedBody } from '../context.ts';

/** A request, or an HTTP/2 stream, which has no version and frames its body itself. */
type Source = Readable & Partial<Pick<IncomingMessage, 'httpVersionMajor' | 'headers'>>;

/** True when a body may follow the head. An HTTP/2 stream says when none does. */
export function hasBody(req: Source & { endAfterHeaders?: boolean }): boolean {
  if (req.endAfterHeaders) return false;
  // HTTP/2 frames a body without either header.
  if (req.httpVersionMajor === undefined || req.httpVersionMajor >= 2 || !req.headers) return true;
  return (
    req.headers['content-length'] !== undefined || req.headers['transfer-encoding'] !== undefined
  );
}

function capture(body: CapturedBody, chunk: unknown, encoding: unknown, max: number): void {
  const buffer = Buffer.isBuffer(chunk)
    ? chunk
    : typeof chunk === 'string'
      ? Buffer.from(chunk, typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8')
      : undefined;
  if (!buffer?.length) return;
  const room = max - body.bytes;
  if (buffer.length > room) body.truncated = true;
  if (room <= 0) return;
  const kept = buffer.length > room ? buffer.subarray(0, room) : buffer;
  body.chunks.push(kept);
  body.bytes += kept.length;
}

/**
 * Copies the request body into `body` as the server reads it, up to `max`
 * bytes. Nothing is read early and the application sees every chunk
 * unchanged: the copy is taken as each chunk enters the stream. `onEnd` is
 * called when the last one has, before the application is told.
 */
export function tapBody(req: Source, body: CapturedBody, max: number, onEnd?: () => void): void {
  if (!hasBody(req)) return;
  const push = req.push;
  req.push = function tapped(this: Source, chunk: unknown, encoding?: BufferEncoding) {
    try {
      if (chunk && !body.truncated) capture(body, chunk, encoding, max);
      body.arriving = chunk !== null;
      if (chunk === null) onEnd?.();
    } catch {
      // Capturing must never break the read.
    }
    return push.call(this, chunk, encoding);
  };
}
