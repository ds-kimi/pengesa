import type { RequestContext } from '../context/context.ts';
import type { Runtime } from '../runtime/runtime.ts';

/**
 * Counts the request against `count: 'failures'` limits when its response
 * finishes with a status of 400 or more. A refusal pengesa answered itself
 * is not counted: it would keep the client locked out for good.
 */
export function watchFailures(runtime: Runtime, context: RequestContext): void {
  const res = context.res;
  if (!res || !runtime.countsFailures) return;
  res.once('finish', () => {
    if (context.refused || res.statusCode < 400) return;
    void runtime.engine.countFailure(context.head, context.user?.id);
  });
}
