import { blockedError, type QueryValues } from '@pengesa/core';
import { currentContext } from '../../../context/context.ts';
import { detectSql } from '../../../detectors/calls/sql.ts';
import { getRuntime } from '../../../runtime/runtime.ts';
import { NO_VALUES } from '../../../tenant/values.ts';
import { type AnyMethod, standIn } from '../../patched.ts';
import { type Proto, patchMethod } from '../classes.ts';

const RUNS = ['run', 'get', 'all', 'iterate'];

/** `source` in better-sqlite3, `sourceSQL` in `node:sqlite`. */
interface Statement {
  source?: unknown;
  sourceSQL?: unknown;
  /** better-sqlite3: `bind()` fixed the values earlier, out of sight. */
  bound?: unknown;
}

/** The values given to `run(...)`: one list, one object of names, or each on its own. */
function valuesOf(statement: Statement, args: readonly unknown[]): QueryValues {
  if (!args.length) return statement.bound === true ? undefined : NO_VALUES;
  const [first] = args;
  const alone = args.length === 1 && typeof first === 'object' && first !== null;
  return alone && !ArrayBuffer.isView(first) ? (first as QueryValues) : args;
}

function wrapRun(original: AnyMethod, hook: string): AnyMethod {
  return standIn(function run(this: unknown, ...args: unknown[]) {
    const statement = this as Statement;
    const text = statement.source ?? statement.sourceSQL;
    if (typeof text === 'string') {
      const refused = checkRun(text, hook, valuesOf(statement, args));
      if (refused) throw refused;
    }
    return original.apply(this, args);
  }, original);
}

function checkRun(text: string, hook: string, values: QueryValues): Error | undefined {
  try {
    const found = detectSql(currentContext(), text, hook, { dialect: 'sqlite' }, values);
    return found && blockedError(found.ruleId, found.reason);
  } catch (error) {
    getRuntime()?.onError(error);
    return undefined;
  }
}

/**
 * Shows the application's `sql` detectors each run of a prepared statement.
 * The built-in checks read the text once, when it is compiled; a detector
 * also asks who is calling and with which values, and an application often
 * prepares its statements at startup. The class of a statement is only
 * reachable from one, so it is patched when the first is made, and only in
 * an application that has such detectors.
 */
export function watchStatement(statement: unknown, hook: string): void {
  if (!statement || typeof statement !== 'object' || !getRuntime()?.detectors) return;
  const proto = Object.getPrototypeOf(statement) as Proto;
  for (const method of RUNS) patchMethod(proto, method, (m) => wrapRun(m, hook));
}
