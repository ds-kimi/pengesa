import { subscribe } from 'node:diagnostics_channel';
import { currentContext, type RequestContext } from '../../../context/context.ts';

/** The incoming request each undici request is made for. */
const contexts = new WeakMap<object, RequestContext>();

/**
 * The context of the request whose response just ended. undici's redirect and
 * retry interceptors send the next request at once, from the callback of a
 * socket that may have been opened for somebody else.
 */
let ending: RequestContext | undefined;

function onEnd({ request }: { request: object }): void {
  ending = contexts.get(request);
  queueMicrotask(() => {
    ending = undefined;
  });
}

/**
 * The request is created inside the `fetch()` call, where the context of
 * the incoming request is current. It is written to a socket later, from
 * the socket's own callbacks, where it is not.
 */
function onCreate({ request }: { request: object }): void {
  const context = ending ?? currentContext();
  if (context) contexts.set(request, context);
}

export function ownerOf(request: object): RequestContext | undefined {
  return contexts.get(request);
}

/** Follows which incoming request each undici request belongs to. */
export function watchOwners(): void {
  subscribe('undici:request:create', onCreate as (message: unknown) => void);
  subscribe('undici:request:trailers', onEnd as (message: unknown) => void);
}
