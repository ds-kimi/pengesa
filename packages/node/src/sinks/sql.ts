import {
  blockedError,
  detectSqlInjection,
  type Finding,
  type QueryValues,
  SINK_RULES,
  type SqlCheckOptions,
  type SqlDialect,
  type SqlInjection,
} from '@pengesa/core';
import { candidatesOf } from '../context/candidates.ts';
import { currentContext, type RequestContext } from '../context/context.ts';
import { detectSql } from '../detectors/calls/sql.ts';
import { countNoContext, markSeen } from '../runtime/hooks.ts';
import { noteQuery } from '../runtime/routes/calls.ts';
import { getRuntime, type Runtime } from '../runtime/runtime.ts';
import { checkTenantQuery } from '../tenant/sql.ts';
import { reportSinkMatch } from './report.ts';
import { reportUntracked } from './untracked.ts';

/** `sent` is the text the driver sends when it writes raw SQL among the values into the query. */
export interface QueryOptions extends SqlCheckOptions {
  sent?: string | undefined;
}

function inspectSql(
  sql: string,
  hook: string,
  options: QueryOptions,
  values: QueryValues,
): Finding | undefined {
  markSeen(hook);
  const runtime = getRuntime();
  if (!runtime || runtime.config.mode === 'off') return undefined;
  const context = currentContext();
  if (!context) {
    countNoContext();
    return undefined;
  }
  const dialect = options.dialect ?? 'postgres';
  const sent = options.sent ?? sql;
  if (context.lastPassedSql !== sent) {
    const found = detectSqlInjection(sent, candidatesOf(context), options);
    const blocked = found
      ? reportMatch(runtime, context, sql, found, hook, dialect)
      : reportUntracked(runtime, context, `a query ran (${hook})`);
    if (blocked) return blocked;
    context.lastPassedSql = sent;
  }
  return checkTenantQuery(runtime, context, { sql, values, dialect, hook });
}

function reportMatch(
  runtime: Runtime,
  context: RequestContext,
  sql: string,
  found: SqlInjection,
  hook: string,
  dialect: SqlDialect,
): Finding | undefined {
  const { candidate } = found;
  noteQuery(sql);
  return reportSinkMatch(runtime, context, SINK_RULES.sqli, {
    reason: `SQL injection in a ${dialect} query (${hook}): ${found.reason}`,
    source: candidate.source,
    key: candidate.key,
    value: candidate.original,
  });
}

/**
 * Checks a query about to be sent by the hook `hook`, with the values bound
 * to it when the driver passes them along. Returns the error to raise
 * instead of running the query when it must be blocked, else undefined. An
 * internal failure lets the query run. `runsLater` is for a statement that
 * is only compiled now: the application's detectors see it when it runs.
 */
export function checkSql(
  sql: string,
  hook: string,
  options: QueryOptions,
  values?: QueryValues,
  runsLater = false,
): Error | undefined {
  let blocked: Finding | undefined;
  try {
    blocked = inspectSql(sql, hook, options, values);
    if (!runsLater) blocked ??= detectSql(sql, hook, options, values);
    if (!runsLater && !blocked) noteQuery(sql, options);
  } catch (error) {
    getRuntime()?.onError(error);
  }
  return blocked ? blockedError(blocked.ruleId, blocked.reason) : undefined;
}
