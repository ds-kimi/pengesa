import type { IncomingMessage } from 'node:http';
import type { CapturedBody } from '../context.ts';

function hasBody(req: IncomingMessage): boolean {
  // HTTP/2 frames a body without either header.
  if (req.httpVersionMajor >= 2) return true;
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
 * unchanged: the copy is taken as each chunk enters the stream.
 */
export function tapBody(req: IncomingMessage, body: CapturedBody, max: number): void {
  if (!hasBody(req)) return;
  const push = req.push;
  req.push = function tapped(this: IncomingMessage, chunk: unknown, encoding?: BufferEncoding) {
    try {
      if (chunk && !body.truncated) capture(body, chunk, encoding, max);
    } catch {
      // Capturing must never break the read.
    }
    return push.call(this, chunk, encoding);
  };
}
