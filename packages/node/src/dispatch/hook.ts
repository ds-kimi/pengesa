import http from 'node:http';
import https from 'node:https';
import { markHook, markSeen } from '../runtime/hooks.ts';
import { handleRequest } from './handle.ts';

const PATCHED: unique symbol = Symbol.for('pengesa.patched') as never;
const HOOK = 'http.dispatch';

type Emit = (this: unknown, event: string | symbol, ...args: unknown[]) => boolean;

function wrapEmit(original: Emit): Emit {
  const emit: Emit = function emit(this: unknown, event, ...args) {
    if (event !== 'request') return original.call(this, event, ...args);
    markSeen(HOOK);
    const [req, res] = args as [http.IncomingMessage, http.ServerResponse];
    return handleRequest(req, res, () => original.call(this, event, ...args));
  };
  Object.defineProperty(emit, PATCHED, { value: true });
  return emit;
}

/**
 * Puts pengesa in front of every HTTP and HTTPS server of the process, by
 * wrapping `emit` for the `request` event. It runs before any framework
 * code and cannot be skipped by a route matcher. Safe to call twice.
 */
export function hookDispatch(): void {
  for (const proto of [http.Server.prototype, https.Server.prototype]) {
    const current = proto.emit as Emit & { [PATCHED]?: boolean };
    if (current[PATCHED]) continue;
    proto.emit = wrapEmit(current) as typeof proto.emit;
  }
  markHook(HOOK, 'installed');
}
