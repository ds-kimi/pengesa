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

interface Stage {
  $match?: unknown;
  $geoNear?: { query?: unknown };
  $vectorSearch?: { filter?: unknown };
  $search?: unknown;
}

/**
 * The filters every matched document passes. A pipeline is read by its first
 * `$match`. The server takes a search only as the first stage, so there it is
 * the filter of the search, or a `$match` right behind it.
 */
function filtersOf(call: TenantFilter): unknown[] {
  if (call.method !== 'aggregate') return [call.filter];
  const [first, second] = (Array.isArray(call.filter) ? call.filter : []) as (Stage | undefined)[];
  const { $match, $geoNear, $vectorSearch, $search } = first ?? {};
  const search = $geoNear ?? $vectorSearch ?? $search;
  return search ? [$geoNear?.query, $vectorSearch?.filter, second?.$match] : [$match];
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
  const { column } = config;
  const tests = filtersOf(call).flatMap((filter) => conditionsOf(filter, column));
  if (tests.some((test) => isTenant(test, tenant))) return undefined;
  const what = tests.length ? 'compared with another tenant' : 'not in the filter';
  const reason = `tenant isolation (${call.hook}): ${call.collection}.${column} is ${what} of ${call.method}`;
  return reportSinkMatch(runtime, context, SINK_RULES.tenant, { reason, value: tenant });
}
