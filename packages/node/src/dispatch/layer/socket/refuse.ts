import { STATUS_CODES } from 'node:http';
import type { Duplex } from 'node:stream';
import type { RequestContext } from '../../../context/context.ts';
import { answerFor, type BlockCause } from '../../answer/page.ts';
import { holdErrors } from '../leave.ts';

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
 * Hands the handshake over once the request layer is done with it. A client
 * that has left by then has nothing to be upgraded.
 */
export function handOver(socket: Duplex, emit: () => boolean): () => boolean {
  const next = holdErrors(socket, emit);
  return () => socket.destroyed || next();
}
