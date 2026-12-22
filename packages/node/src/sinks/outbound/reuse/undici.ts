import { subscribe } from 'node:diagnostics_channel';
import type { Socket } from 'node:net';
import { namedIn } from '@pengesa/core';
import { currentContext, type RequestContext } from '../../../context/context.ts';
import { detectOutbound } from '../../../detectors/calls/outbound.ts';
import { checkOutbound } from '../check.ts';
import { noteRedirect } from '../redirect.ts';

/** The request object undici publishes; `origin` is `scheme://host:port`. */
interface UndiciRequest {
  origin?: unknown;
}

const contexts = new WeakMap<object, RequestContext>();

function targetOf(request: UndiciRequest): { host: string; port: number | undefined } | undefined {
  const origin = namedIn(String(request.origin ?? ''));
  return origin && { host: origin.host, port: origin.port };
}

/**
 * The request is created inside the `fetch()` call, where the context of
 * the incoming request is current. It is written to a socket later, from
 * the socket's own callbacks, where it is not.
 */
function onCreate({ request }: { request: UndiciRequest }): void {
  const context = currentContext();
  if (context) contexts.set(request, context);
}

/** Published before the first byte of the request is written. */
function onSendHeaders({ request, socket }: { request: UndiciRequest; socket: Socket }): void {
  const context = contexts.get(request);
  const target = targetOf(request);
  if (!context || !target || !socket.remoteAddress) return;
  const blocked =
    detectOutbound(context, target.host, target.port) ??
    checkOutbound(context, { ...target, address: socket.remoteAddress });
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
  subscribe('undici:request:create', onCreate as (message: unknown) => void);
  subscribe('undici:client:sendHeaders', onSendHeaders as (message: unknown) => void);
  subscribe('undici:request:headers', (message) => {
    const { request, response } = message as {
      request: UndiciRequest;
      response: { statusCode?: number; headers?: unknown };
    };
    const target = targetOf(request);
    if (!target) return;
    const location = locationIn(response.headers);
    const reply = {
      ...target,
      status: response.statusCode,
      location,
      base: String(request.origin),
    };
    noteRedirect(contexts.get(request), reply);
  });
}
