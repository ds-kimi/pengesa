import { MAX_FIELDS, type UserValue } from '@pengesa/core';
import { currentContext } from '../context/context.ts';
import { getRuntime } from '../runtime/runtime.ts';
import { warnNotInstalled } from './guard-job.ts';
import { addMarks } from './marks.ts';
import { tellUnread } from './run/unread.ts';
import { unwrapResult } from './unwrap.ts';
import { storedValues } from './walk.ts';

/**
 * Leaves read from one value at most. The last 1,000 distinct ones are kept;
 * the bound only stops a huge value from costing a walk of all of it.
 */
const MAX_WALK = 50 * MAX_FIELDS;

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
 * The last 1,000 distinct texts marked in a request or job are kept, the
 * oldest dropped first, so marking rows one by one in a loop keeps the
 * current row checked. A single call that holds more than that keeps its
 * last 1,000 and is reported under `input.untracked` the next time a sink
 * runs. A `pg` result or a mysql2 `[rows, fields]` pair is read as its rows;
 * class instances are skipped, and one that is all there is gets reported. Without `install()` nothing
 * is marked, and one line on stderr says so.
 */
export function untrusted<T>(value: T): T {
  try {
    const runtime = getRuntime();
    if (!runtime) warnNotInstalled();
    if (!runtime || runtime.config.mode === 'off') return value;
    const context = currentContext();
    if (!context) {
      warnOutside(runtime.onError);
      return value;
    }
    const leaves: UserValue[] = [];
    const rows = unwrapResult(value);
    const whole = storedValues(rows, leaves, MAX_WALK);
    if (!leaves.length) tellUnread(rows, runtime.onError);
    if (!addMarks(context, leaves) || !whole) context.storedFull = true;
    // A query that passed before these marks has not been compared with them.
    delete context.lastPassedSql;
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
