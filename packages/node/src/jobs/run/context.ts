import { JOB_METHOD, MAX_FIELDS } from '@pengesa/core';
import { refresh } from '../../context/cache.ts';
import { currentContext, type RequestContext } from '../../context/context.ts';
import { isGenerator, keepContext } from './generator.ts';

type Handed = Pick<
  RequestContext,
  'inherited' | 'inheritedPart' | 'markedBefore' | 'storedFull' | 'startedBy' | 'behind'
>;

/**
 * What a job takes over from the request, the socket message or the job it
 * was started from, while that one goes on. Past its end, a timer or a queue
 * loop it started is no longer about that client.
 *
 * A queue consumer may start the next job before the one at hand is over,
 * without end. So the marks of the jobs before are bounded, newest first, and
 * apart from the values of the request, of which there is only one.
 */
function handedOver(): Handed {
  const parent = currentContext();
  const ended = parent?.ended ? parent.ended() : (parent?.res?.writableEnded ?? true);
  if (!parent || ended) return {};
  const own = [...(parent.stored?.values() ?? [])].reverse();
  const marked = [...own, ...(parent.markedBefore ?? [])].slice(0, MAX_FIELDS);
  const isRequest = parent.job === undefined;
  const part = isRequest ? refresh(parent).base : parent.inheritedPart;
  const { user, userChecked, userDenied, tenant } = parent;
  return {
    startedBy: {
      ...(user && { user, userDenied }),
      ...(userChecked !== undefined && { userChecked }),
      ...(tenant !== undefined && { tenant }),
    },
    ...(part && { inherited: part.values, inheritedPart: part }),
    markedBefore: marked,
    // Not from job to job: in a chain of them every one would be reported for the first.
    ...(isRequest && parent.storedFull && { storedFull: true }),
    ...(part && parent.behind && { behind: true }),
  };
}

/** True for a promise that is nothing more, so that another one can take its place. */
const isBare = (promise: Promise<unknown>): boolean =>
  Object.getPrototypeOf(promise) === Promise.prototype && !Object.keys(promise).length;

/**
 * Runs a handler and calls `end` when it is over. The caller gets the promise
 * that comes after `end`: with a second one on the side, a job that fails and
 * that nobody awaits would no longer be an unhandled rejection.
 */
export function whenDone<R>(run: () => R, end: () => void): R {
  let pending = false;
  try {
    const result = run();
    if (isGenerator(result)) {
      pending = true;
      keepContext(result, end);
      return result;
    }
    // Only a real promise: calling `then` starts a lazy query.
    if (result instanceof Promise) {
      pending = true;
      const next = result.finally(end);
      // `promisify(exec)` gives one that carries its process: the caller needs that very one.
      if (isBare(result)) return next as R;
      next.catch(() => {});
    }
    return result;
  } finally {
    if (!pending) end();
  }
}

/** A context for a job: no HTTP request, no response to answer on, a name. */
export function jobContext(name: string, ended: () => boolean): RequestContext {
  return {
    head: { method: JOB_METHOD, url: `/${encodeURIComponent(name)}` },
    res: undefined,
    body: { chunks: [], bytes: 0, truncated: false },
    job: name,
    ended,
    ...handedOver(),
  };
}
