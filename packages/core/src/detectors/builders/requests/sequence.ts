import { parseDuration, show } from '../../../config/values.ts';
import { defineDetector } from '../../define.ts';
import { MAX_VALUES } from '../../memory/scope.ts';
import type { Detector } from '../../types.ts';
import { type BuilderOptions, declared, refuse } from '../options.ts';
import { type SequenceKey, valuesAt } from './key.ts';

export interface SequenceOptions extends BuilderOptions {
  routes: readonly string[];
  /** The value that is counted. */
  key: SequenceKey;
  /**
   * `'different'`, the default, counts different values: somebody walks
   * through ids. `'same'` counts the uses of one value: a coupon is replayed.
   */
  count?: 'different' | 'same';
  /** How many a window allows; the next one is found. */
  limit: number;
  /** Milliseconds, or `'30s'`, `'10m'`, `'1h'`. */
  window: number | string;
  /** Count each client on its own, the default, or all of them together. */
  across?: 'client' | 'everyone';
}

function checkCounts(options: SequenceOptions): number {
  const { id, count = 'different', across = 'client', limit, window } = options;
  if (count !== 'different' && count !== 'same') refuse(id, 'count must be "different" or "same"');
  if (across !== 'client' && across !== 'everyone')
    refuse(id, 'across must be "client" or "everyone"');
  if (!Number.isInteger(limit) || limit < 1 || limit >= MAX_VALUES)
    refuse(id, `limit must be a whole number from 1 to ${MAX_VALUES - 1} (got ${show(limit)})`);
  const ms = parseDuration(window);
  if (!ms) refuse(id, `window must be milliseconds or a duration like "10m" (got ${show(window)})`);
  return ms;
}

/**
 * Finds a series that no single request shows: ids tried one after the
 * other, a code used again and again. Counts live in this process, so
 * several instances each allow `limit`. A client is its address here,
 * since a request is looked at before `setUser` is called; without an
 * address nothing is counted.
 */
export function sequence(options: SequenceOptions): Detector<'request'> {
  const { id, key, limit, count = 'different', across = 'client' } = options;
  const window = checkCounts(options);
  const valuesOf = valuesAt(id, key);
  const same = count === 'same';
  return defineDetector({
    ...declared(options, same ? 'One value is used again and again' : 'Values are tried in turn'),
    on: 'request',
    check({ request, user, memory }) {
      const scope = across === 'everyone' ? memory.everyone : memory;
      if (scope === memory && request.ip === undefined && user === undefined) return undefined;
      const values = valuesOf(request);
      // Looked at before it is counted: it would push out what is remembered.
      if (values.length > MAX_VALUES) return { reason: `${MAX_VALUES} values in one request` };
      for (const value of values) {
        const n = same ? scope.hit(value, window) : scope.seen('', value, window);
        if (n > limit) return { reason: `more than ${limit} ${count} values in a window`, value };
      }
      return undefined;
    },
  });
}
