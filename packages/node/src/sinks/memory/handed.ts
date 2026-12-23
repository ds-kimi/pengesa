import type { QueryValues } from '@pengesa/core';
import { currentContext } from '../../context/context.ts';
import { detectedOf, outside } from '../../detectors/state.ts';

/** A query an ORM was allowed to send, until the ORM answers. */
export interface Handed {
  sql: string;
  values: QueryValues;
}

const listOf = (values: QueryValues): readonly unknown[] =>
  Array.isArray(values) ? values : Object.values(values ?? {});

// An adapter turns `true` into 1 and a `Date` into text before the driver
// sees them. Only what cannot be the same value tells two calls apart.
function isSameValue(a: unknown, b: unknown): boolean {
  if (a === null || a === undefined) return b === null || b === undefined;
  if (typeof a === 'object') return true;
  return String(a) === String(b) || (typeof a === 'boolean' && Number(a) === Number(b));
}

/**
 * Remembers a query that was checked where the application gave it to its
 * ORM, so that the driver under it does not report it a second time. The
 * function returned forgets it, for when the ORM has answered. Other queries
 * go through the driver meanwhile (`BEGIN`, those sent at the same time),
 * which is why the last one is not enough here.
 */
export function handOn(handed: Handed): () => void {
  const detected = detectedOf(currentContext() ?? outside());
  detected.handed ??= new Set();
  const { handed: all } = detected;
  all.add(handed);
  return () => {
    all.delete(handed);
  };
}

/**
 * True for a query an ORM is sending right now, already checked there. Values
 * that differ make it another call: the tenant check has to read them. They
 * are left out where the driver only compiles the text, and empty for a
 * statement whose values were fixed earlier with `bind()`.
 */
export function wasHandedOn(sql: string, values?: QueryValues): boolean {
  const handed = (currentContext() ?? outside()).detected?.handed;
  if (!handed?.size) return false;
  for (const one of handed) {
    if (one.sql !== sql) continue;
    const sent = listOf(one.values);
    const here = listOf(values);
    if (!here.length) return true;
    if (sent.length === here.length && sent.every((v, i) => isSameValue(v, here[i]))) return true;
  }
  return false;
}
