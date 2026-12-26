import { subscribe } from 'node:diagnostics_channel';
import type { Socket } from 'node:net';
import { namedIn } from '@pengesa/core';
import { detectOutbound } from '../../../detectors/calls/outbound.ts';
import { outLoud } from '../../../detectors/loud.ts';
import { checkOutbound } from '../check.ts';
import { noteRedirect } from '../redirect.ts';
import { throughProxy } from './dialled.ts';
import { ownerOf, watchOwners } from './owner.ts';

/** The request object undici publishes; `origin` is `scheme://host:port`. */
interface UndiciRequest {
  origin?: unknown;
  path?: unknown;
}

function targetOf(url: unknown): { host: string; port: number | undefined } | undefined {
  const named = namedIn(String(url ?? ''));
  return named && { host: named.host, port: named.port };
}

/** The URL whose answer this is: a forward proxy is the origin, and gets the whole URL as path. */
function askedOf({ origin, path }: UndiciRequest): string {
  return typeof path === 'string' && /^https?:/i.test(path) ? path : String(origin);
}

/** Published before the first byte of the request is written. */
function onSendHeaders({ request, socket }: { request: UndiciRequest; socket: Socket }): void {
  const context = ownerOf(request);
  const target = targetOf(request.origin);
  if (!context || !target || !socket.remoteAddress) return;
  const asked = { ...target, address: socket.remoteAddress };
  const blocked = outLoud(
    () =>
      detectOutbound(context, target.host, target.port) ??
      checkOutbound(context, throughProxy(socket, asked, target.port)),
  );
  if (blocked) socket.destroy(blocked);
}

/** undici gives response headers as a flat list of name and value buffers. */
function locationIn(headers: unknown): string | undefined {
  const list = Array.isArray(headers) ? headers : [];
  for (let i = 0; i + 1 < list.length; i += 2) {
    if (String(list[i]).toLowerCase() === 'location') return String(list[i + 1]);
  }
  return undefined;
}

/**
 * Watches requests made through undici, which is what `fetch` is: the same
 * two gaps as for `node:http`, reused sockets and redirects.
 */
export function watchUndici(): void {
  watchOwners();
  subscribe('undici:client:sendHeaders', onSendHeaders as (message: unknown) => void);
  subscribe('undici:request:headers', (message) => {
    const { request, response } = message as {
      request: UndiciRequest;
      response: { statusCode?: number; headers?: unknown };
    };
    const base = askedOf(request);
    const target = targetOf(base);
    if (!target) return;
    const location = locationIn(response.headers);
    const reply = {
      ...target,
      status: response.statusCode,
      location,
      base,
    };
    noteRedirect(ownerOf(request), reply);
  });
}
