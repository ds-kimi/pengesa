import {
  checkTenantSql,
  type Finding,
  type QueryValues,
  SINK_RULES,
  type SqlDialect,
  type TenantProblem,
} from '@pengesa/core';
import type { RequestContext, TenantChecked } from '../context/context.ts';
import type { Runtime } from '../runtime/runtime.ts';
import { reportSinkMatch } from '../sinks/report.ts';
import { tenantOf } from './set-tenant.ts';

export interface TenantQuery {
  sql: string;
  values: QueryValues;
  dialect: SqlDialect;
  hook: string;
}

const heldBy = (values: QueryValues): readonly unknown[] => (values ? Object.values(values) : []);

/**
 * True for the same call seen again: one query goes through several hooks.
 * The values are compared one by one, because a list filled again with
 * another tenant's id is still the same list.
 */
function isSame(last: TenantChecked, query: TenantQuery, tenant: string): boolean {
  if (last.sql !== query.sql || last.values !== query.values || last.tenant !== tenant)
    return false;
  const held = heldBy(query.values);
  return held.length === last.held.length && held.every((v, i) => Object.is(v, last.held[i]));
}

/**
 * Checks that a query keeps to the request's tenant. Returns the finding
 * when it must not run. A query too complex to read is reported, never
 * blocked. One call that goes through several hooks is reported once, and
 * one that was refused is refused again when it is tried again.
 */
export function checkTenantQuery(
  runtime: Runtime,
  context: RequestContext,
  query: TenantQuery,
): Finding | undefined {
  const config = runtime.config.tenant;
  const tenant = config && tenantOf(context);
  if (!config?.column || tenant === undefined) return undefined;
  const last = context.tenantChecked;
  if (last && isSame(last, query, tenant)) return last.refused;
  const column = config.column.toLowerCase();
  const problem = checkTenantSql(query.sql, { ...config, ...query, column, tenant });
  const refused = problem && reportTenant(runtime, context, query.hook, problem, tenant);
  const { sql, values } = query;
  context.tenantChecked = { sql, values, held: heldBy(values), tenant, refused };
  return refused;
}

/** Reports a query that does not keep to the tenant; returns the finding when it must not run. */
export function reportTenant(
  runtime: Runtime,
  context: RequestContext,
  hook: string,
  { sure, reason }: TenantProblem,
  tenant: string,
): Finding | undefined {
  const text = `tenant isolation (${hook}): ${sure ? '' : 'unsure: '}${reason}`;
  return reportSinkMatch(
    runtime,
    context,
    SINK_RULES.tenant,
    { reason: text, value: tenant },
    !sure,
  );
}
