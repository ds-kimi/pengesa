import { touch } from '../../ratelimit/lru.ts';
import type { MemoryScope } from './memory.ts';

interface Entry {
  until: number;
  hits: number;
  values: Set<string> | undefined;
}

export type Entries = Map<string, Entry>;

/** Keys kept per detector. */
export const MAX_ENTRIES = 20_000;
/** Different values kept per key: past it, `seen` stops counting. */
export const MAX_VALUES = 1_000;
/** Longer keys and values are cut: a client chooses them. */
const MAX_TEXT = 200;

/** The entry of `key`, new when its window is over; a window starts at the first use. */
function entryOf(entries: Entries, key: string, windowMs: number, now: number): Entry {
  const known = entries.get(key);
  const entry =
    known && known.until > now ? known : { until: now + windowMs, hits: 0, values: undefined };
  touch(entries, key, entry, MAX_ENTRIES);
  return entry;
}

/** The counts of one owner, a client or everyone, inside the entries of a detector. */
export function scopeOf(entries: Entries, owner: string, now: () => number): MemoryScope {
  const who = owner.slice(0, MAX_TEXT);
  return {
    hit(key, windowMs) {
      return ++entryOf(entries, `h${who}\n${key.slice(0, MAX_TEXT)}`, windowMs, now()).hits;
    },
    seen(key, value, windowMs) {
      const entry = entryOf(entries, `s${who}\n${key.slice(0, MAX_TEXT)}`, windowMs, now());
      entry.values ??= new Set();
      if (entry.values.size < MAX_VALUES) entry.values.add(value.slice(0, MAX_TEXT));
      return entry.values.size;
    },
  };
}
