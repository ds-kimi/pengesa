import type { ClientRequest } from 'node:http';
import type { Socket } from 'node:net';
import type { RequestContext } from '../../../context/context.ts';
import { detectOutbound } from '../../../detectors/calls/outbound.ts';
import { outLoud } from '../../../detectors/loud.ts';
import { checkAllowedHost } from '../allowed.ts';
import { checkOutbound } from '../check.ts';
import { throughProxy, wasDialledFor } from './dialled.ts';

/** The origin a request of `node:http` asks for, as its `Host` header says it. */
export function originOf(request: ClientRequest): string {
  return `${request.protocol}//${request.getHeader('host') ?? request.host}`;
}

/** The port of that origin: behind a proxy it is not the one of the socket. */
export function portOf(request: ClientRequest): number | undefined {
  const origin = originOf(request);
  if (!URL.canParse(origin)) return undefined;
  return Number(new URL(origin).port) || (request.protocol === 'https:' ? 443 : 80);
}

/** `host` of a request is what the application asked for, without the port. */
function refusalOf(request: ClientRequest, socket: Socket, context: RequestContext | undefined) {
  const target = { host: request.host, address: socket.remoteAddress, port: socket.remotePort };
  return (
    detectOutbound(context, target.host, target.port) ??
    checkOutbound(context, throughProxy(socket, target, portOf(request)))
  );
}

/**
 * Checks a request before it is written to `socket`. One that is still
 * connecting was looked at by the connect hook, for whoever opened it: an
 * agent with `maxSockets` opens the connection of a request that waited when
 * the one of somebody else closes, and there the hook knew the wrong request.
 */
export function checkAsked(
  request: ClientRequest,
  socket: Socket | null,
  context: RequestContext | undefined,
): void {
  if (socket?.remoteAddress) {
    const refused = refusalOf(request, socket, context);
    if (refused) request.destroy(refused);
  } else if (socket?.connecting && context && !wasDialledFor(socket, context)) {
    // Ahead of the listener with which Node writes what is waiting.
    socket.once('connect', () => {
      const { host, port } = throughProxy(
        socket,
        { host: request.host, port: socket.remotePort },
        portOf(request),
      );
      const refused = outLoud(
        () => checkAllowedHost(context, host, port) ?? refusalOf(request, socket, context),
      );
      if (refused) request.destroy(refused);
    });
  }
}
