import { JOB_METHOD, type UserValue } from '@pengesa/core';
import { valuesOf } from '../../context/candidates.ts';
import { currentContext, type RequestContext } from '../../context/context.ts';

/**
 * The values of the request, the socket message or the job this job was
 * started from, while that one goes on. Past its end, a timer or a queue
 * loop it started is no longer about that client.
 */
function liveValues(): readonly UserValue[] {
  const parent = currentContext();
  const ended = parent?.ended ? parent.ended() : (parent?.res?.writableEnded ?? true);
  return parent && !ended ? valuesOf(parent) : [];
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
    inherited: liveValues(),
  };
}
