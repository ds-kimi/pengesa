import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { sniffText } from '@pengesa/core';
import { contextStore } from '../../../runtime/runtime.ts';
import { type RequestContext, runWithContext } from '../../context.ts';
import { type FrameOutput, feedFrames, frameState } from './frames.ts';

type Emit = (this: unknown, event: string | symbol, ...args: unknown[]) => boolean;

/** True for a handshake that asks for a WebSocket, the only protocol whose messages are read. */
export function isWebSocket(req: IncomingMessage): boolean {
  const upgrade = req.headers.upgrade;
  return typeof upgrade === 'string' && upgrade.trim().toLowerCase() === 'websocket';
}

/**
 * The context a handler of these messages runs in: the handshake's values
 * and each message's text. A binary message counts when it is text, since
 * `JSON.parse(String(data))` reads it the same.
 */
function messageContext(handshake: RequestContext, out: FrameOutput): RequestContext {
  const messages: string[] = [];
  for (const { data, binary } of out.messages) {
    const text = binary ? sniffText(data) : data.toString('utf8');
    if (text) messages.push(text);
  }
  const { head, local, incoming, ended, user, tenant, userChecked, userDenied } = handshake;
  const body = { chunks: [], bytes: 0, truncated: out.incomplete };
  return {
    head,
    res: undefined,
    body,
    messages,
    handshake,
    ...(user && { user }),
    ...(tenant !== undefined && { tenant }),
    // Reported when the user was named: not once more for each message.
    ...(userChecked !== undefined && { userChecked, userDenied }),
    ...(local && { local }),
    ...(incoming && { incoming }),
    ...(ended && { ended }),
  };
}

/**
 * Reads the WebSocket messages a client sends on `socket` after the
 * handshake, as the socket hands each read to its listeners. The listeners
 * of a read that completes a message run in a context of their own with
 * that message's values, so the query a message handler runs is checked
 * against what the client sent in it. Other events keep the handshake's
 * context. The application sees every byte unchanged.
 */
export function tapWebSocket(socket: Duplex, handshake: RequestContext, max: number): void {
  const state = frameState();
  const store = contextStore();
  const emit = socket.emit as Emit;
  socket.emit = function tapped(this: unknown, event: string | symbol, ...args: unknown[]) {
    let context = handshake;
    const chunk = args[0];
    if (event === 'data' && Buffer.isBuffer(chunk)) {
      try {
        const out = feedFrames(state, chunk, max);
        if (out.messages.length || out.incomplete) context = messageContext(handshake, out);
      } catch {
        // Reading frames must never break the socket.
      }
    }
    if (store.getStore() === context) return emit.call(this, event, ...args);
    return runWithContext(context, () => emit.call(this, event, ...args));
  } as typeof socket.emit;
}
