import http from 'node:http';
import http2, { type ServerHttp2Stream } from 'node:http2';
import https from 'node:https';
import { markHook, markSeen } from '../runtime/hooks.ts';
import { handleRequest } from './handle.ts';
import { handleHandshake } from './layer/handshake.ts';
import { handleStream } from './stream.ts';

const PATCHED: unique symbol = Symbol.for('pengesa.patched') as never;
const HOOK = 'http.dispatch';

type Emit = (this: unknown, event: string | symbol, ...args: unknown[]) => boolean;

// `checkContinue` and `checkExpectation` replace `request` for a request
// that carries an `Expect` header, on a server that listens for them.
const REQUEST_EVENTS = new Set<unknown>(['request', 'checkContinue', 'checkExpectation']);
const HANDSHAKE_EVENTS = new Set<unknown>(['upgrade', 'connect']);

function wrapEmit(original: Emit): Emit {
  const emit: Emit = function emit(this: unknown, event, ...args) {
    const forward = () => original.call(this, event, ...args);
    if (REQUEST_EVENTS.has(event)) {
      markSeen(HOOK);
      const [req, res] = args as [http.IncomingMessage, http.ServerResponse];
      return handleRequest(req, res, forward);
    }
    if (event === 'stream') {
      markSeen(HOOK);
      return handleStream(args[0] as ServerHttp2Stream, args[1], forward);
    }
    if (HANDSHAKE_EVENTS.has(event)) {
      markSeen(HOOK);
      return handleHandshake(args[0] as http.IncomingMessage, args[1], forward);
    }
    return forward();
  };
  Object.defineProperty(emit, PATCHED, { value: true });
  return emit;
}

/**
 * The classes of the HTTP/2 servers. Node does not export them: they are
 * read from a server of each kind, which opens nothing until it listens.
 * Their `request` event carries the same two objects as HTTP/1.
 */
function http2Servers(): object[] {
  return [http2.createServer(), http2.createSecureServer()].map(
    (server) => Object.getPrototypeOf(server) as object,
  );
}

/**
 * Puts pengesa in front of every HTTP, HTTPS and HTTP/2 server of the
 * process, by wrapping `emit` for the events that carry a request (HTTP/2's
 * raw `stream` event included). It runs
 * before any framework code and cannot be skipped by a route matcher. Safe
 * to call twice.
 */
export function hookDispatch(): void {
  const protos = [http.Server.prototype, https.Server.prototype, ...http2Servers()];
  for (const proto of protos as Array<{ emit: Emit & { [PATCHED]?: boolean } }>) {
    if (proto.emit[PATCHED]) continue;
    proto.emit = wrapEmit(proto.emit);
  }
  markHook(HOOK, 'installed');
}
