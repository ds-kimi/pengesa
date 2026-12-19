import type { EventEmitter } from 'node:events';
import { contextStore } from '../runtime/runtime.ts';
import { type RequestContext, runWithContext } from './context.ts';

type Emit = (this: unknown, ...args: unknown[]) => boolean;

/**
 * Makes every listener of `emitter` run inside `context`. The events of a
 * request and its response (`data`, `end`, `finish`, `close`) are emitted
 * while Node reads the socket, which is outside the call chain of the
 * handler: a query run from `req.on('end', ...)`, or from the callback of a
 * body parser built on it (busboy, formidable), would otherwise be made with
 * no request in sight and go unchecked.
 */
export function bindEvents(emitter: EventEmitter, context: RequestContext): void {
  const emit = emitter.emit as Emit;
  const store = contextStore();
  emitter.emit = function bound(this: unknown, ...args: unknown[]): boolean {
    if (store.getStore() === context) return emit.apply(this, args);
    return runWithContext(context, () => emit.apply(this, args));
  } as typeof emitter.emit;
}
