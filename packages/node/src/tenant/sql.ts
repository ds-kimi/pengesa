import {
  checkTenantSql,
  type Finding,
  type QueryValues,
  SINK_RULES,
  type SqlDialect,
} from '@pengesa/core';
import type { RequestContext } from '../context/context.ts';
import type { Runtime } from '../runtime/runtime.ts';
import { reportSinkMatch } from '../sinks/report.ts';
import { tenantOf } from './set-tenant.ts';

export interface TenantQuery {
  sql: string;
  values: QueryValues;
  dialect: SqlDialect;
  hook: string;
}

/** True when this text and these values were checked last for the request. */
function checkedBefore(context: RequestContext, query: TenantQuery): boolean {
  const last = context.tenantChecked;
  if (last && last.sql === query.sql && last.values === query.values) return true;
  context.tenantChecked = { sql: query.sql, values: query.values };
  return false;
}

/**
 * Checks that a query keeps to the request's tenant. Returns the finding
 * when it must not run. A query too complex to read is reported, never
 * blocked. One call that goes through several hooks is checked once.
 */
export function checkTenantQuery(
  runtime: Runtime,
  context: RequestContext,
  query: TenantQuery,
): Finding | undefined {
  const config = runtime.config.tenant;
  const tenant = config && tenantOf(context);
  if (!config || tenant === undefined || checkedBefore(context, query)) return undefined;
  const problem = checkTenantSql(query.sql, {
    ...config,
    ...query,
    column: config.column.toLowerCase(),
    tenant,
  });
  if (!problem) return undefined;
  const unsure = problem.sure ? '' : 'unsure: ';
  const reason = `tenant isolation (${query.hook}): ${unsure}${problem.reason}`;
  return reportSinkMatch(
    runtime,
    context,
    SINK_RULES.tenant,
    { reason, value: tenant },
    !problem.sure,
  );
}
