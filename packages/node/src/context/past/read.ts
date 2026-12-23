import { addBody, addValue, type Late, newPast, openClosed, type PastValues } from '@pengesa/core';
import type { RequestContext, RequestPart } from '../context.ts';

/** Twice the default of `body.maxBytes`. A longer body takes more than the time there is to parse. */
const MAX_BYTES = 2 * 1024 * 1024;
/** Bounds the memory: a body of 1 MB can hold 500,000 numbers. */
const MAX_VALUES = 300_000;
/** Values between two looks at the clock. */
const EACH = 64;

/** Reads the bodies again without the limit on the number of values, as far as there is time. */
export function readPast(context: RequestContext, part: RequestPart, late: Late): PastValues {
  const past = newPast();
  let calls = 0;
  // Once it is false it stays so: a body is read by several parsers, one after the other.
  const limit = (count: number): boolean => {
    past.whole &&= count < MAX_VALUES && (++calls % EACH !== 0 || !late());
    return !past.whole;
  };
  const read = (body: string, type: string, bytes?: Uint8Array) => {
    if (body.length > MAX_BYTES) past.whole = false;
    if (past.whole) addBody(past, body, type, bytes, limit);
  };
  for (const value of part.values) addValue(past, value.value, value, value.isKey);
  for (const { body, bodyOthers, bodyBytes, contentType } of part.readings)
    for (const text of [body, ...bodyOthers])
      if (text !== undefined) read(text, contentType, bodyBytes);
  for (const message of context.messages ?? []) read(message, '');
  openClosed(past, late);
  return past;
}
