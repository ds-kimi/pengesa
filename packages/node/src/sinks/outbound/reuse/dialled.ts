import type { ClientRequest } from 'node:http';
import net, { type Socket } from 'node:net';
import type { OutboundTarget } from '@pengesa/core';

/** Where each socket was sent by the application, before any name was resolved. */
const dialled = new WeakMap<object, { host: string; port: number | undefined }>();

export function noteDialled(socket: Socket, host: string, port: number | undefined): void {
  dialled.set(socket, { host, port });
}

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

/**
 * The forward proxy `socket` leads to when a request to `host` and `port` is
 * written to it, or undefined. An address dialled on the port of the request
 * is no proxy: the application resolved the name itself.
 */
export function proxyOf(
  socket: Socket,
  host: string,
  port: number | undefined,
): { host: string; port: number | undefined } | undefined {
  // TLS inside a tunnel is a socket of its own around the one that was dialled.
  const { _parent: inner } = socket as { _parent?: object | null };
  const to = dialled.get(socket) ?? (inner ? dialled.get(inner) : undefined);
  return !to || to.host === host || (net.isIP(to.host) && to.port === port) ? undefined : to;
}

/**
 * The connection to check for a request to `target` written to `socket`. The
 * address of a forward proxy is often private: read as the address of
 * `target`, it made every public host a client names look internal.
 */
export function throughProxy(
  socket: Socket,
  target: OutboundTarget,
  port: number | undefined,
): OutboundTarget {
  return { ...target, ...proxyOf(socket, target.host, port) };
}
