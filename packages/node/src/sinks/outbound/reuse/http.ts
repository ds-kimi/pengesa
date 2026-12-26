import { subscribe } from 'node:diagnostics_channel';
import type { ClientRequest, IncomingMessage } from 'node:http';
import { currentContext, type RequestContext } from '../../../context/context.ts';
import { isQuiet } from '../../../detectors/quiet.ts';
import { noteRedirect } from '../redirect.ts';
import { noteMade, openWhereMade } from './agent/queued.ts';
import { checkAsked, originOf, portOf } from './asked.ts';
import { proxyOf } from './dialled.ts';

const contexts = new WeakMap<ClientRequest, RequestContext>();

/** Nobody's for an event on its way out: a client that names the host of the webhook would stop it. */
const ownerHere = () => (isQuiet() ? undefined : currentContext());

function onCreated({ request }: { request: ClientRequest }): void {
  noteMade(request);
  const context = ownerHere();
  if (!context) return;
  contexts.set(request, context);
  // Emitted before anything is written to a socket the agent kept open.
  request.once('socket', (socket) => checkAsked(request, socket, context));
}

/** Node before 22.12 has no `created` channel: the check comes later there. */
function onStart({ request }: { request: ClientRequest }): void {
  if (contexts.has(request)) return;
  const context = ownerHere();
  if (!context) return;
  contexts.set(request, context);
  checkAsked(request, request.socket, context);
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
  openWhereMade();
  subscribe('http.client.request.created', onCreated as (message: unknown) => void);
  subscribe('http.client.request.start', onStart as (message: unknown) => void);
  subscribe('http.client.response.finish', onResponse as (message: unknown) => void);
}
