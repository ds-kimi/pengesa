import {
  blockedError,
  detectSqlInjection,
  type Finding,
  SINK_RULES,
  type SqlCheckOptions,
  type SqlDialect,
  type SqlInjection,
} from '@pengesa/core';
import { candidatesOf, isIncomplete } from '../context/candidates.ts';
import { currentContext, type RequestContext } from '../context/context.ts';
import { countNoContext, markSeen } from '../runtime/hooks.ts';
import { getRuntime, type Runtime } from '../runtime/runtime.ts';
import { reportSinkMatch } from './report.ts';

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
    : reportUntracked(runtime, context, hook);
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
 * Reports, once per request, a query that ran while part of the request was
 * out of sight. The query was compared with what was captured and nothing
 * matched; what was not captured could not be compared.
 */
function reportUntracked(
  runtime: Runtime,
  context: RequestContext,
  hook: string,
): Finding | undefined {
  if (context.untrackedReported || !isIncomplete(context)) return undefined;
  context.untrackedReported = true;
  return reportSinkMatch(runtime, context, SINK_RULES.untracked, {
    reason: `a query ran (${hook}) for a request with more input than is tracked`,
    source: 'body',
    key: '',
    value: '',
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
