import { MAX_FIELDS, MAX_HEAD_FIELDS, type NormalizedRequest, type UserValue } from '@pengesa/core';

const isMany = (values: readonly UserValue[]): boolean =>
  values.length >= MAX_FIELDS &&
  values.filter(({ source }) => source === 'body').length >= MAX_FIELDS;

/**
 * True when a part of the request has as many values as are kept of it, so
 * that some may be lost. It is a sign, not a count: the cost of being wrong
 * is a second look. `messages` are the values of its WebSocket messages, each
 * of which is read up to the same limit as a body.
 */
export function isFull(
  { query, cookies, values }: NormalizedRequest,
  messages: readonly UserValue[],
): boolean {
  if (Math.max(query.length, cookies.length) >= MAX_HEAD_FIELDS) return true;
  return isMany(values) || isMany(messages);
}
