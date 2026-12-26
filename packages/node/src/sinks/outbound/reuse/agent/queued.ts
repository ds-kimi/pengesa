import { AsyncLocalStorage } from 'node:async_hooks';
import http, { type ClientRequest } from 'node:http';
import { type AnyMethod, isPatched, standIn } from '../../../patched.ts';

type Run = ReturnType<typeof AsyncLocalStorage.snapshot>;

/** Runs code as if it were called where the request was made. */
const madeIn = new WeakMap<object, Run>();

export function noteMade(request: ClientRequest): void {
  madeIn.set(request, AsyncLocalStorage.snapshot());
}

/**
 * An agent with `maxSockets` opens the connection of a request that waited
 * when the one before it closes, in the context of that one. When it was
 * refused, everybody who waited behind it was refused as well: one client
 * could stop the calls that the application makes for the others.
 */
export function openWhereMade(): void {
  const proto = http.Agent.prototype as unknown as { createSocket?: AnyMethod };
  const original = proto.createSocket;
  // Not in the documentation of Node: another runtime may not have it.
  if (typeof original !== 'function' || isPatched(original)) return;
  proto.createSocket = standIn(function createSocket(this: unknown, ...args: unknown[]) {
    const run = madeIn.get(args[0] as object);
    return run ? run(() => original.apply(this, args)) : original.apply(this, args);
  }, original);
}
