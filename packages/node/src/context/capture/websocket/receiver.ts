import type { Duplex, Writable } from 'node:stream';
import { type RequestContext, runWithContext } from '../../context.ts';

type Write = (
  chunk: unknown,
  encoding: BufferEncoding,
  done: (error?: Error | null) => void,
) => void;

/** The stream in which `ws` puts what it reads from `socket`; undefined for another library. */
function receiverOf(socket: Duplex): (Writable & { _write: Write }) | undefined {
  const key = Object.getOwnPropertySymbols(socket).find((s) => s.description === 'websocket');
  const owner = key && (socket as unknown as Record<symbol, { _receiver?: unknown }>)[key];
  const receiver = owner?._receiver as (Writable & { _write?: unknown }) | undefined;
  return typeof receiver?._write === 'function' ? (receiver as never) : undefined;
}

/**
 * Has `ws` read each chunk in the context made for it. With
 * `allowSynchronousEvents: false` (the default of 8.15 and 8.16) or a
 * compressed message, `ws` keeps the next chunks until it is done with this
 * one, and then goes on in the context of this one: their messages would be
 * compared with the values of another. True once it is done.
 */
export function followReceiver(socket: Duplex, contexts: WeakMap<object, RequestContext>): boolean {
  const receiver = receiverOf(socket);
  if (!receiver) return false;
  const write = receiver._write;
  receiver._write = function followedWrite(this: Writable, chunk, encoding, done) {
    const context = contexts.get(chunk as object);
    const next = () => write.call(this, chunk, encoding, done);
    return context ? runWithContext(context, next) : next();
  };
  return true;
}
