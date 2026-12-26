import net, { type Socket } from 'node:net';
import type { OutboundTarget } from '@pengesa/core';
import { currentContext, type RequestContext } from '../../../context/context.ts';
import { isQuiet } from '../../../detectors/quiet.ts';

interface Dialled {
  host: string;
  port: number | undefined;
  /** The request it was opened for; absent for an event on its way out, which is not checked. */
  by: RequestContext | undefined;
}

/** Where each socket was sent by the application, before any name was resolved. */
const dialled = new WeakMap<object, Dialled>();

export function noteDialled(socket: Socket, host: string, port: number | undefined): void {
  dialled.set(socket, { host, port, by: isQuiet() ? undefined : currentContext() });
}

/** True for a socket opened on behalf of `context`, whose checks the connect hook ran. */
export function wasDialledFor(socket: Socket, context: RequestContext): boolean {
  return dialOf(socket)?.by === context;
}

/** TLS inside a tunnel is a socket of its own around the one that was dialled. */
function dialOf(socket: Socket): Dialled | undefined {
  const { _parent: inner } = socket as { _parent?: object | null };
  return dialled.get(socket) ?? (inner ? dialled.get(inner) : undefined);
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
  const to = dialOf(socket);
  if (!to || to.host === host || (net.isIP(to.host) && to.port === port)) return undefined;
  return { host: to.host, port: to.port };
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
