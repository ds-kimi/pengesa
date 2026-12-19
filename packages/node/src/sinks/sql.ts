import {
  blockedError,
  detectSqlInjection,
  type Finding,
  SINK_RULES,
  type SqlCheckOptions,
  type SqlDialect,
  type SqlInjection,
} from '@pengesa/core';
import { candidatesOf } from '../context/candidates.ts';
import { currentContext, type RequestContext } from '../context/context.ts';
import { countNoContext, markSeen } from '../runtime/hooks.ts';
import { getRuntime, type Runtime } from '../runtime/runtime.ts';
import { reportSinkMatch } from './report.ts';
import { reportUntracked } from './untracked.ts';

function inspectSql(sql: string, hook: string, options: SqlCheckOptions): Finding | undefined {
  markSeen(hook);
  const runtime = getRuntime();
  if (!runtime || runtime.config.mode === 'off') return undefined;
  const context = currentContext();
  if (!context) {
    countNoContext();
    return undefined;
  }
  if (context.lastPassedSql === sql) return undefined;
  const found = detectSqlInjection(sql, candidatesOf(context), options);
  const dialect = options.dialect ?? 'postgres';
  const blocked = found
    ? reportMatch(runtime, context, found, hook, dialect)
    : reportUntracked(runtime, context, `a query ran (${hook})`);
  if (!blocked) context.lastPassedSql = sql;
  return blocked;
}

function reportMatch(
  runtime: Runtime,
  context: RequestContext,
  found: SqlInjection,
  hook: string,
  dialect: SqlDialect,
): Finding | undefined {
  const { candidate } = found;
  return reportSinkMatch(runtime, context, SINK_RULES.sqli, {
    reason: `SQL injection in a ${dialect} query (${hook}): ${found.reason}`,
    source: candidate.source,
    key: candidate.key,
    value: candidate.original,
  });
}

/**
 * Checks a query about to be sent by the hook `hook`. Returns the error to
 * raise instead of running the query when it must be blocked, else
 * undefined. An internal failure lets the query run.
 */
export function checkSql(sql: string, hook: string, options: SqlCheckOptions): Error | undefined {
  let blocked: Finding | undefined;
  try {
    blocked = inspectSql(sql, hook, options);
  } catch (error) {
    getRuntime()?.onError(error);
  }
  return blocked ? blockedError(blocked.ruleId, blocked.reason) : undefined;
}
