import { subscribe } from 'node:diagnostics_channel';
import { currentContext, type RequestContext } from '../../../context/context.ts';
import { isQuiet } from '../../../detectors/quiet.ts';

/** The incoming request each undici request is made for. */
const contexts = new WeakMap<object, RequestContext>();

/**
 * The request whose response just ended, and the context that was current
 * then. undici's redirect and retry interceptors send the next request at
 * once, from the callback of a socket that may have been opened for somebody
 * else.
 */
let ending:
  | { owner: RequestContext | undefined; during: RequestContext | undefined; quiet: boolean }
  | undefined;

function onEnd({ request }: { request: object }): void {
  ending = { owner: contexts.get(request), during: currentContext(), quiet: isQuiet() };
  queueMicrotask(() => {
    ending = undefined;
  });
}

/**
 * The request is created inside the `fetch()` call, where the context of
 * the incoming request is current. It is written to a socket later, from
 * the socket's own callbacks, where it is not. A `nextTick` of another
 * request can run before `ending` is cleared: it has a context of its own.
 */
function onCreate({ request }: { request: object }): void {
  const [current, quiet] = [currentContext(), isQuiet()];
  const follows = ending?.during === current && ending?.quiet === quiet;
  // An event on its way out is nobody's. What follows a request of the
  // application is not one, also when the socket was opened to send an event.
  const context = (follows ? ending?.owner : undefined) ?? (quiet ? undefined : current);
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
