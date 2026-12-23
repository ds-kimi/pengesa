import type { QueryValues } from '@pengesa/core';
import { currentContext } from '../../context/context.ts';
import { detectedOf, outside } from '../../detectors/state.ts';
import { tenantOf } from '../../tenant/set-tenant.ts';

/** A query an ORM was allowed to send, until the ORM answers. */
export interface Handed {
  sql: string;
  values: QueryValues;
}

/** The same, with who it was checked for: the answer is not that of another tenant or user. */
export interface HandedFor extends Handed {
  tenant: string | undefined;
  user: string | undefined;
}

const listOf = (values: QueryValues): readonly unknown[] =>
  Array.isArray(values) ? values : Object.values(values ?? {});

// An adapter turns `true` into 1 and a `Date` into text before the driver
// sees them. Only what cannot be the same value tells two calls apart.
function isSameValue(a: unknown, b: unknown): boolean {
  if (a === null || a === undefined) return b === null || b === undefined;
  if (Array.isArray(a) && Array.isArray(b)) return isSameList(a, b);
  if (typeof a === 'object') return true;
  return String(a) === String(b) || (typeof a === 'boolean' && Number(a) === Number(b));
}

const isSameList = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length && a.every((v, i) => isSameValue(v, b[i]));

/**
 * Remembers a query that was checked where the application gave it to its
 * ORM, so that the driver under it does not report it a second time. The
 * function returned forgets it, for when the ORM has answered. Other queries
 * go through the driver meanwhile (`BEGIN`, those sent at the same time),
 * which is why the last one is not enough here.
 */
export function handOn({ sql, values }: Handed): () => void {
  const context = currentContext() ?? outside();
  const detected = detectedOf(context);
  detected.handed ??= new Set();
  const { handed: all } = detected;
  const handed = { sql, values, tenant: tenantOf(context), user: context.user?.id };
  all.add(handed);
  return () => {
    all.delete(handed);
  };
}

/**
 * True for a query an ORM is sending right now, already checked there for the
 * same tenant and user. Values that differ make it another call: the tenant
 * check has to read them. They are undefined where the driver only compiles
 * the text.
 */
export function wasHandedOn(sql: string, values?: QueryValues): boolean {
  const context = currentContext() ?? outside();
  const handed = context.detected?.handed;
  if (!handed?.size) return false;
  const tenant = tenantOf(context);
  for (const one of handed) {
    if (one.sql !== sql || one.tenant !== tenant || one.user !== context.user?.id) continue;
    if (values === undefined || isSameList(listOf(one.values), listOf(values))) return true;
  }
  return false;
}
