import type { IncomingMessage } from 'node:http';
import { state } from '../../../runtime/runtime.ts';

/** How much of a refused upload is read before its connection is closed all the same. */
export interface LingerLimits {
  /** From the answer to the close. */
  totalMs: number;
  /** Without a byte from the client. */
  idleMs: number;
  bytes: number;
  /** Connections of the process kept open at once: a flood of refused clients must not use up the sockets. */
  connections: number;
}

export const LIMITS: LingerLimits = {
  totalMs: 30_000,
  idleMs: 5_000,
  bytes: 100 * 1024 * 1024,
  connections: 100,
};

const OPEN = 'node.lingering';
/** How many connections are kept open now, in every copy of pengesa. */
export const openNow = (): number => (state().slots.get(OPEN) as number | undefined) ?? 0;
const addOpen = (by: number) => void state().slots.set(OPEN, openNow() + by);

/** Reads what is left of `req` for nobody, then calls `close`: at its end, or at a limit. */
export function discard(req: IncomingMessage, limits: LingerLimits, close: () => void): void {
  const { socket } = req;
  const last = socket.bytesRead + limits.bytes;
  const total = setTimeout(close, limits.totalMs).unref();
  const idle = setTimeout(close, limits.idleMs).unref();
  addOpen(1);
  // Neither the bytes nor an end: a handler that was reading would take the part it has for the whole.
  req.push = (chunk: unknown) => {
    if (chunk === null) close();
    return true;
  };
  // On the socket, since Node gives a request that nobody reads no `push`.
  socket.on('data', () => {
    if (socket.bytesRead > last) close();
    else idle.refresh();
  });
  socket.once('close', () => {
    clearTimeout(total);
    clearTimeout(idle);
    addOpen(-1);
  });
  // Paused when the handler read more slowly than the client sends.
  socket.resume();
}
