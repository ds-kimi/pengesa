import { runWithContext } from '../context/context.ts';
import { getRuntime, state } from '../runtime/runtime.ts';
import { jobContext, whenDone } from './run/context.ts';
import { shapedAs } from './run/shape.ts';

const NOT_INSTALLED =
  '[pengesa] guardJob/untrusted called but pengesa is not installed in this process: ' +
  'nothing is checked. Call install() or start with --import.\n';

/**
 * Says once per process, on stderr, that the job helpers have no runtime to
 * check with. A cron script or a worker started without `--import` runs
 * its jobs bare, and nothing else would tell.
 */
export function warnNotInstalled(): void {
  const slots = state().slots;
  if (slots.has('node.jobs.notInstalled')) return;
  slots.set('node.jobs.notInstalled', true);
  process.stderr.write(NOT_INSTALLED);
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
 * Every run gets a fresh context. A finding is reported with method `JOB`
 * and the job's name as its path; the allow list does not apply to jobs.
 * Started while a request or another job goes on, the job also checks
 * the values of that one. Without `install()` the handler runs unchecked and
 * one line says so on stderr. Returns a function with the handler's own
 * signature.
 */
export function guardJob<A extends unknown[], R>(
  name: string,
  handler: (...args: A) => R,
): (...args: A) => R {
  return shapedAs(function guardedJob(this: unknown, ...args: A): R {
    const runtime = getRuntime();
    const run = () => handler.apply(this, args);
    if (!runtime) warnNotInstalled();
    if (!runtime || runtime.config.mode === 'off') return run();
    let ended = false;
    const end = () => {
      ended = true;
    };
    const context = jobContext(name, () => ended);
    return runWithContext(context, () => whenDone(run, end));
  }, handler);
}
