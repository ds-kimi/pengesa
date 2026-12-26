import type { IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import { discard, LIMITS, type LingerLimits, openNow } from './discard.ts';

/**
 * Has the connection of a refused request stay open until its body is read.
 * Closed as soon as the answer is written, with bytes still on their way, it
 * is reset, and the client gets an error in place of the answer. Node closes
 * it with `destroySoon`, once the answer is sent.
 */
export function readRestFirst(
  req: IncomingMessage | undefined,
  limits: LingerLimits = LIMITS,
): void {
  const socket: Partial<Socket> | undefined = req?.socket;
  const original = socket?.destroySoon;
  if (!req || !socket || req.complete || typeof original !== 'function') return;
  const close = () => original.call(socket);
  socket.destroySoon = () => {
    socket.destroySoon = original;
    if (req.complete || socket.destroyed || openNow() >= limits.connections) close();
    else discard(req, limits, close);
  };
}
