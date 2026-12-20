import { MAX_FIELDS } from '@pengesa/core';
import { currentContext } from '../context/context.ts';
import { getRuntime } from '../runtime/runtime.ts';
import { storedValues } from './walk.ts';

const OUTSIDE =
  'untrusted() was called outside a request and outside guardJob(): its values are not ' +
  'checked. Run the job through guardJob().';

/**
 * Marks data the client wrote earlier as client input for the rest of the
 * current request or job: a row read back from the database, a job's
 * payload, a message from a queue. Every sink check then treats its text
 * leaves like values of the request, so a stored name that later closes a
 * quote in a query built by concatenation is caught as it would have been
 * in the request that sent it. Returns `value` unchanged.
 *
 * Pass the fields users wrote, not whole tables: a value the application
 * wrote itself, such as a stored SQL fragment, is reported when it shapes a
 * query, and that is a false positive.
 *
 * Up to 1,000 values per request or job are kept. Past that the call is
 * reported under `input.untracked` the next time a sink runs.
 */
export function untrusted<T>(value: T): T {
  try {
    const runtime = getRuntime();
    if (!runtime || runtime.config.mode === 'off') return value;
    const context = currentContext();
    if (!context) {
      warnOutside(runtime.onError);
      return value;
    }
    context.stored ??= [];
    const kept = context.stored.length < MAX_FIELDS;
    if (!kept || !storedValues(value, context.stored, MAX_FIELDS)) context.storedFull = true;
  } catch (error) {
    getRuntime()?.onError(error);
  }
  return value;
}

let warned = false;

/** Says once per process that `untrusted()` had nothing to attach its values to. */
function warnOutside(report: (error: unknown) => void): void {
  if (warned) return;
  warned = true;
  report(new Error(OUTSIDE));
}
