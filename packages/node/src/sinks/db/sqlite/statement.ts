import { blockedError, type QueryValues } from '@pengesa/core';
import { detectSql } from '../../../detectors/calls/sql.ts';
import { isRecording, noteQuery } from '../../../runtime/routes/calls.ts';
import { getRuntime } from '../../../runtime/runtime.ts';
import { wasHandedOn } from '../../memory/handed.ts';
import { type AnyMethod, standIn } from '../../patched.ts';
import { hooksOf, type Proto, patchMethod } from '../classes.ts';
import { valuesOf, wrapBind } from './values.ts';

const RUNS = ['run', 'get', 'all', 'iterate'];

/** `source` in better-sqlite3, `sourceSQL` in `node:sqlite`. */
interface Statement {
  source?: unknown;
  sourceSQL?: unknown;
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
  patchMethod(proto, 'bind', wrapBind);
  for (const method of RUNS) patchMethod(proto, method, (m) => wrapRun(m, hook));
}
