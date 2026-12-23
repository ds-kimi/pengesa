import { subscribe } from 'node:diagnostics_channel';
import type { ClientRequest, IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import { currentContext, type RequestContext } from '../../../context/context.ts';
import { detectOutbound } from '../../../detectors/calls/outbound.ts';
import { checkOutbound } from '../check.ts';
import { noteRedirect } from '../redirect.ts';
import { originOf, portOf, proxyOf, throughProxy } from './dialled.ts';

const contexts = new WeakMap<ClientRequest, RequestContext>();

/** `host` of a request is what the application asked for, without the port. */
function check(request: ClientRequest, socket: Socket | null): void {
  // No remote address yet: the socket is still connecting, and the connect
  // hook decides.
  if (!socket?.remoteAddress) return;
  const context = contexts.get(request);
  const target = { host: request.host, address: socket.remoteAddress, port: socket.remotePort };
  const blocked =
    detectOutbound(context, target.host, target.port) ??
    checkOutbound(context, throughProxy(socket, target, portOf(request)));
  if (blocked) request.destroy(blocked);
}

function onCreated({ request }: { request: ClientRequest }): void {
  const context = currentContext();
  if (!context) return;
  contexts.set(request, context);
  // Emitted before anything is written to a socket the agent kept open.
  request.once('socket', (socket) => check(request, socket));
}

/** Node before 22.12 has no `created` channel: the check comes later there. */
function onStart({ request }: { request: ClientRequest }): void {
  if (contexts.has(request)) return;
  const context = currentContext();
  if (!context) return;
  contexts.set(request, context);
  check(request, request.socket);
}

function onResponse(message: { request: ClientRequest; response: IncomingMessage }): void {
  const { request, response } = message;
  const { host, socket } = request;
  const port = portOf(request);
  noteRedirect(contexts.get(request), {
    host,
    port: socket && proxyOf(socket, host, port) ? port : socket?.remotePort,
    status: response.statusCode,
    location: response.headers.location,
    base: originOf(request),
  });
}

/**
 * Watches requests made with `node:http` and `node:https`: a request sent
 * on a kept-alive socket opens no connection, so the connect hook never
 * sees it, and a redirect is only visible in the response.
 */
export function watchHttpClient(): void {
  subscribe('http.client.request.created', onCreated as (message: unknown) => void);
  subscribe('http.client.request.start', onStart as (message: unknown) => void);
  subscribe('http.client.response.finish', onResponse as (message: unknown) => void);
}
