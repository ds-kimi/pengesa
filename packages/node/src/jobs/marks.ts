import { MAX_FIELDS, type UserValue } from '@pengesa/core';
import type { RequestContext } from '../context/context.ts';

/**
 * Keys a mark by its text, keys apart from values: the same name in a
 * thousand rows is one value to look for, and NoSQL checks tell a key from
 * a value.
 */
const markKey = (value: UserValue) => (value.isKey ? `k:${value.value}` : `v:${value.value}`);

/**
 * Adds `values` to the marks of `context`, most recent last. The store holds
 * at most 1,000 distinct texts and drops the oldest first, so a job that
 * marks row by row always has its current row checked. Returns false when
 * this call alone held more distinct texts than are kept: some of its own
 * marks were dropped.
 */
export function addMarks(context: RequestContext, values: readonly UserValue[]): boolean {
  context.stored ??= new Map();
  const marks = context.stored;
  const before = marks.size;
  const touched = new Set<string>();
  let added = false;
  let lost = false;
  for (const value of values) {
    const key = markKey(value);
    added ||= !marks.has(key);
    marks.delete(key);
    marks.set(key, value);
    touched.add(key);
    if (marks.size <= MAX_FIELDS) continue;
    const oldest = marks.keys().next().value as string;
    marks.delete(oldest);
    lost ||= touched.has(oldest);
  }
  // The checks are rebuilt only when what they look for changed.
  if (added || marks.size !== before) context.storedVersion = (context.storedVersion ?? 0) + 1;
  return !lost;
}
