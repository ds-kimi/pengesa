import { digest } from './digest.ts';
import { addValue, type Entries, entryOf } from './entries.ts';
import type { MemoryScope } from './memory.ts';

/** Different values kept per key: past it, `seen` stops counting. */
export const MAX_VALUES = 1_000;
/** Longer keys and values are cut: a client chooses them. */
const MAX_TEXT = 200;

/** The counts of one owner, a client or everyone, inside the entries of a detector. */
export function scopeOf(entries: Entries, owner: string, now: () => number): MemoryScope {
  const who = owner.slice(0, MAX_TEXT);
  const nameOf = (kind: string, key: string) => `${kind}${digest(key.slice(0, MAX_TEXT))} ${who}`;
  return {
    hit(key, windowMs) {
      return ++entryOf(entries, nameOf('h', key), windowMs, now()).hits;
    },
    seen(key, value, windowMs) {
      const entry = entryOf(entries, nameOf('s', key), windowMs, now());
      if (entry.values.size < MAX_VALUES)
        addValue(entries, entry, digest(value.slice(0, MAX_TEXT)));
      return entry.values.size;
    },
  };
}
