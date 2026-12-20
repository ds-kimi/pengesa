import { JOB_METHOD } from '@pengesa/core';
import { currentContext, type RequestContext, runWithContext } from '../context/context.ts';
import { getRuntime } from '../runtime/runtime.ts';

/** A context for a job: no HTTP request, no response to answer on, a name. */
function jobContext(name: string): RequestContext {
  return {
    head: { method: JOB_METHOD, url: `/${encodeURIComponent(name)}` },
    res: undefined,
    body: { chunks: [], bytes: 0, truncated: false },
    job: name,
    stored: [],
  };
}

/**
 * Runs work that has no request (a queue consumer, a cron job, a worker's
 * message handler) in a context of its own, so that the sink checks run in
 * it. Values handed to `untrusted()` inside the job, such as the job's
 * payload or rows read back from the database, are then checked at every
 * sink like the values of a request, under the same rules.
 *
 * ```ts
 * new Worker('digest', guardJob('weekly-digest', async (job) => {
 *   const rows = untrusted(await db.query('select name from users'));
 *   ...
 * }));
 * ```
 *
 * A finding is reported with method `JOB` and the job's name as its path;
 * the allow list does not apply to jobs. Called while a request is being
 * served, the handler runs in that request's context, whose values stay
 * relevant. Returns a function with the handler's own signature.
 */
export function guardJob<A extends unknown[], R>(
  name: string,
  handler: (...args: A) => R,
): (...args: A) => R {
  return function guardedJob(this: unknown, ...args: A): R {
    const runtime = getRuntime();
    const run = () => handler.apply(this, args);
    if (!runtime || runtime.config.mode === 'off' || currentContext()) return run();
    return runWithContext(jobContext(name), run);
  };
}
