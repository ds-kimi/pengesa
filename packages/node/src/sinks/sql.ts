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
import { compare } from '../context/past/compare.ts';
import { detectSql } from '../detectors/calls/sql.ts';
import { countNoContext, markSeen } from '../runtime/hooks.ts';
import { noteQuery } from '../runtime/routes/calls.ts';
import { getRuntime, type Runtime } from '../runtime/runtime.ts';
import { checkTenantQuery } from '../tenant/sql.ts';
import { deniedUser } from '../user/deny.ts';
import { wasHandedOn } from './memory/handed.ts';
import type { PassedSql } from './memory/passed.ts';
import { reportSinkMatch } from './report.ts';
import { reportUntracked } from './untracked.ts';

/** `sent` is the text the driver sends when it writes raw SQL among the values into the query. */
export interface QueryOptions extends SqlCheckOptions {
  sent?: string | undefined;
  /**
   * Set by the hook of an ORM, the first to see a query: one with the same
   * text that is still being sent is another call, and answers nothing for it.
   */
  first?: true;
}

/**
 * True when this text was checked and allowed for the request, read the way
 * it is read now. A MySQL pool does not know that the connection it picks
 * runs with NO_BACKSLASH_ESCAPES: the connection, which does, looks again.
 */
function hasPassed({ lastPassedSql: last }: RequestContext, now: PassedSql): boolean {
  if (last?.sql !== now.sql || last.dialect !== now.dialect) return false;
  // A value marked or received since then was not compared with it.
  if (last.against !== now.against) return false;
  // Not known in Postgres: it was read both ways.
  const both = last.backslash === undefined && now.dialect === 'postgres';
  return both || last.backslash === now.backslash || !now.sql.includes('\\');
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
  if (!context) return void countNoContext();
  const denied = deniedUser(runtime, context);
  if (denied?.action === 'block') return denied;
  const dialect = options.dialect ?? 'postgres';
  const sent = options.sent ?? sql;
  const backslash = options.backslashEscapes ?? (dialect === 'mysql' ? true : undefined);
  const against = candidatesOf(context);
  const passed = { sql: sent, dialect, backslash, against };
  if (!hasPassed(context, passed)) {
    const { found, looked } = compare(context, { text: sent, how: 'written' }, (candidates) =>
      detectSqlInjection(sent, candidates, options),
    );
    const blocked = found
      ? reportMatch(runtime, context, sql, found, hook, dialect)
      : reportUntracked(runtime, context, `a query ran (${hook})`, looked);
    if (blocked) return blocked;
    context.lastPassedSql = passed;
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
    if (!options.first && wasHandedOn(sql, runsLater ? undefined : values)) {
      markSeen(hook);
      return undefined;
    }
    blocked = inspectSql(sql, hook, options, values);
    if (!runsLater) blocked ??= detectSql(sql, hook, options, values);
    if (!runsLater && !blocked) noteQuery(sql, options);
  } catch (error) {
    getRuntime()?.onError(error);
  }
  return blocked ? blockedError(blocked.ruleId, blocked.reason) : undefined;
}
