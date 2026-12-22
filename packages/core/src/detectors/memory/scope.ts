import { digest } from './digest.ts';
import { addValue, type Entries, entryOf, NOBODY } from './entries.ts';
import type { MemoryScope } from './memory.ts';

/** Different values kept per key: past it, `seen` stops counting. */
export const MAX_VALUES = 1_000;
/** A longer name of a client is cut. Keys and values are not: their end can be what differs. */
const MAX_NAME = 200;

/**
 * The counts of one owner, a client or everyone, inside the entries of a
 * detector. `maker` is the client that adds to them.
 */
export function scopeOf(
  entries: Entries,
  owner: string,
  now: () => number,
  maker: string = owner,
): MemoryScope {
  const who = owner.slice(0, MAX_NAME);
  const client = maker.slice(0, MAX_NAME);
  // A share for each window: the counts of a share then end in the order they
  // were made, and a long one does not keep the short ones after it.
  const use = (windowMs: number) => ({
    client: client === NOBODY ? NOBODY : `${windowMs} ${client}`,
    windowMs,
    now: now(),
  });
  // A key counted per minute and per hour is two counts.
  const nameOf = (kind: string, key: string, windowMs: number) =>
    `${kind}${windowMs} ${digest(key)} ${who}`;
  return {
    hit(key, windowMs) {
      return ++entryOf(entries, nameOf('h', key, windowMs), use(windowMs)).hits;
    },
    seen(key, value, windowMs) {
      const entry = entryOf(entries, nameOf('s', key, windowMs), use(windowMs));
      if (entry.values.size < MAX_VALUES) addValue(entries, entry, digest(value));
      return entry.values.size;
    },
  };
}
