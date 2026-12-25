import { type Finding, SINK_RULES } from '@pengesa/core';
import type { RequestContext } from '../context/context.ts';
import type { Runtime } from '../runtime/runtime.ts';
import { reportSinkMatch } from '../sinks/report.ts';
import { tenantOf } from './set-tenant.ts';

export interface TenantFilter {
  collection: string;
  method: string;
  /** The filter of the call; for `aggregate`, its pipeline. */
  filter: unknown;
  hook: string;
}

/** The `{ column: value }` tests every matched document must pass. */
function conditionsOf(filter: unknown, column: string): unknown[] {
  if (!filter || typeof filter !== 'object' || Array.isArray(filter)) return [];
  const record = filter as Record<string, unknown>;
  const own = Object.hasOwn(record, column) ? [record[column]] : [];
  const and = Array.isArray(record.$and) ? record.$and : [];
  return [...own, ...and.flatMap((part) => conditionsOf(part, column))];
}

/**
 * An id as text. An `ObjectId`, a `UUID` or a `Long` of the driver counts as
 * what it prints: `setTenant` takes a string, and the filter the id itself.
 */
function idText(value: unknown): string | undefined {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint')
    return String(value);
  const bson = value && typeof value === 'object' && '_bsontype' in value;
  return bson ? String(value) : undefined;
}

/** `'t1'`, `{ $eq: 't1' }` or an id that reads the same as the tenant. */
function isTenant(test: unknown, tenant: string): boolean {
  const equal = test && typeof test === 'object' && '$eq' in test ? test.$eq : test;
  return idText(equal) === tenant;
}

/** The filter the call matches documents with: a pipeline's first `$match`. */
function filterOf(call: TenantFilter): unknown {
  if (call.method !== 'aggregate') return call.filter;
  const first = Array.isArray(call.filter) ? call.filter[0] : undefined;
  return (first as { $match?: unknown } | undefined)?.$match;
}

/**
 * Checks that a MongoDB call keeps to the request's tenant: its filter must
 * hold `{ [column]: tenant }` at the top level or in a top-level `$and`.
 * Returns the finding when the call must not run.
 */
export function checkTenantFilter(
  runtime: Runtime,
  context: RequestContext,
  call: TenantFilter,
): Finding | undefined {
  const config = runtime.config.tenant;
  const tenant = config && tenantOf(context);
  const name = call.collection.toLowerCase();
  // `tenant.setting` is about Postgres: a collection has no policy to rely on.
  if (!config?.column || tenant === undefined) return undefined;
  if (!(config.tables?.includes(name) ?? true)) return undefined;
  if (config.ignore.includes(name)) return undefined;
  const tests = conditionsOf(filterOf(call), config.column);
  if (tests.some((test) => isTenant(test, tenant))) return undefined;
  const what = tests.length ? 'compared with another tenant' : 'not in the filter';
  const reason = `tenant isolation (${call.hook}): ${call.collection}.${config.column} is ${what} of ${call.method}`;
  return reportSinkMatch(runtime, context, SINK_RULES.tenant, { reason, value: tenant });
}
