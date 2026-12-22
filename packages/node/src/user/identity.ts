import type { RequestContext } from '../context/context.ts';
import type { Runtime } from '../runtime/runtime.ts';
import { state } from '../runtime/runtime.ts';

/** `id` as text; undefined for what cannot stand for somebody. */
export function idText(id: unknown): string | undefined {
  const usable = typeof id === 'string' || typeof id === 'number' || typeof id === 'bigint';
  return usable && id !== '' ? String(id) : undefined;
}

/**
 * Says once per process that `call` was given an id it cannot use. An
 * `ObjectId` is refused and not printed: any object prints as something, and
 * every user would then be `[object Object]`.
 */
export function sayUnusable(runtime: Runtime, call: 'setUser' | 'setTenant', id: unknown): void {
  const name = `node.${call}.unusable`;
  const { slots } = state();
  if (slots.has(name)) return;
  slots.set(name, true);
  const got = id === '' ? 'an empty text' : id === null ? 'null' : typeof id;
  runtime.onError(
    new Error(`${call} was given ${got} as id and did nothing: give it a text or a number`),
  );
}

/**
 * Keeps who is calling on `context`. Named in the handler of a WebSocket
 * message (`connection_init`, a login packet), it holds for the messages
 * that follow on the socket as well.
 */
export function keepIdentity(
  context: RequestContext,
  who: Pick<RequestContext, 'user' | 'tenant'>,
): void {
  Object.assign(context, who);
  if (context.handshake) Object.assign(context.handshake, who);
}
