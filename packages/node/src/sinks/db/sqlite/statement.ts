import { blockedError, type QueryValues } from '@pengesa/core';
import { detectSql } from '../../../detectors/calls/sql.ts';
import { isRecording, noteQuery } from '../../../runtime/routes/calls.ts';
import { getRuntime } from '../../../runtime/runtime.ts';
import { NO_VALUES } from '../../../tenant/values.ts';
import { wasHandedOn } from '../../memory/handed.ts';
import { type AnyMethod, standIn } from '../../patched.ts';
import { hooksOf, type Proto, patchMethod } from '../classes.ts';

const RUNS = ['run', 'get', 'all', 'iterate'];

/** `source` in better-sqlite3, `sourceSQL` in `node:sqlite`. */
interface Statement {
  source?: unknown;
  sourceSQL?: unknown;
  /** better-sqlite3: `bind()` fixed the values earlier, out of sight. */
  bound?: unknown;
}

const isNames = (arg: unknown): arg is Record<string, unknown> =>
  typeof arg === 'object' && arg !== null && !Array.isArray(arg) && !ArrayBuffer.isView(arg);

/**
 * The values given to `run(...)`: one list, one object of names, or each on
 * its own. An object next to other values names some of them, and the others
 * are numbered from 1.
 */
function valuesOf(statement: Statement, args: readonly unknown[]): QueryValues {
  if (!args.length) return statement.bound === true ? undefined : NO_VALUES;
  const list = args.filter((arg) => !isNames(arg)).flat();
  const names = args.filter(isNames);
  if (!names.length) return list;
  return Object.assign({}, ...list.map((value, i) => ({ [i + 1]: value })), ...names);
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
    if (wasHandedOn(text, values)) return undefined;
    const found = detectSql(text, hook, { dialect: 'sqlite' }, values);
    if (found) return blockedError(found.ruleId, found.reason);
    noteQuery(text, { dialect: 'sqlite' });
    return undefined;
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
 * an application that has such detectors or keeps the routes inventory.
 */
export function watchStatement(statement: unknown, database: unknown): void {
  if (!statement || typeof statement !== 'object' || !(getRuntime()?.detectors || isRecording()))
    return;
  const [hook = 'sqlite'] = hooksOf(database);
  const proto = Object.getPrototypeOf(statement) as Proto;
  for (const method of RUNS) patchMethod(proto, method, (m) => wrapRun(m, hook));
}
