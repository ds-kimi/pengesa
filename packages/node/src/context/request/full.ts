import { MAX_FIELDS, MAX_HEAD_FIELDS, type NormalizedRequest } from '@pengesa/core';

/**
 * True when a part of the request has as many values as are kept of it, so
 * that some may be lost. It is a sign, not a count: the cost of being wrong
 * is one report.
 */
export function isFull({ query, cookies, values }: NormalizedRequest): boolean {
  if (Math.max(query.length, cookies.length) >= MAX_HEAD_FIELDS) return true;
  if (values.length < MAX_FIELDS) return false;
  return values.filter(({ source }) => source === 'body').length >= MAX_FIELDS;
}
