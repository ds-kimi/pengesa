import { STATUS_CODES } from 'node:http';
import type { Duplex } from 'node:stream';
import type { RequestContext } from '../../../context/context.ts';
import { answerFor, type BlockCause } from '../../respond.ts';

/** Answers on the socket itself, since a handshake has no response object, and closes it. */
export function refuseSocket(
  socket: Duplex,
  context: RequestContext,
  cause: BlockCause | undefined,
): boolean {
  if (socket.destroyed || socket.writableEnded) return false;
  const { status, contentType, body, headers } = answerFor(context, cause);
  const fields = {
    'content-type': contentType,
    'cache-control': 'no-store',
    ...headers,
    'content-length': Buffer.byteLength(body),
    connection: 'close',
  };
  const lines = Object.entries(fields).map(([name, value]) => `${name}: ${value}\r\n`);
  context.refused = true;
  socket.once('finish', () => socket.destroy());
  socket.end(
    `HTTP/1.1 ${status} ${STATUS_CODES[status] ?? 'Refused'}\r\n${lines.join('')}\r\n${body}`,
  );
  return true;
}

/**
 * Hands the handshake over once the request layer is done with it. Until
 * then nobody listens on the socket, and an error without a listener ends
 * the process. A client that has left by then has nothing to be upgraded.
 */
export function handOver(socket: Duplex, emit: () => boolean): () => boolean {
  const ignore = () => {};
  socket.on('error', ignore);
  return () => {
    if (socket.destroyed) return true;
    socket.off('error', ignore);
    return emit();
  };
}
