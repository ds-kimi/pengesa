import { markHook } from '../../runtime/hooks.ts';
import { state } from '../../runtime/runtime.ts';
import { hookSocketConnect } from './connect.ts';
import { watchHttpClient } from './reuse/http.ts';
import { watchUndici } from './reuse/undici.ts';

const WATCHING = 'node.outbound.watching';

/**
 * Checks outbound connections where they are dialled: at socket connect,
 * with the address the name resolved to. It covers `http`, `https`, `fetch`
 * and any client library without replacing any of them. Requests on sockets
 * that are already open, and redirects, are followed through the
 * diagnostics channels of Node's two HTTP clients. Safe to call twice.
 */
export function hookOutbound(): void {
  hookSocketConnect();
  const slots = state().slots;
  // A second bundled copy must not subscribe again: each request would be
  // checked, and each redirect recorded, twice.
  if (!slots.get(WATCHING)) {
    slots.set(WATCHING, true);
    watchHttpClient();
    watchUndici();
  }
  markHook('net.connect', 'installed');
}
