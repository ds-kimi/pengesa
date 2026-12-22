/** One count: its uses, and the values it has seen. */
export interface Entry {
  until: number;
  hits: number;
  /** Digests, never the values. */
  values: Set<number>;
}

/** The counts of one detector, the one used longest ago first. */
export interface Entries {
  readonly byKey: Map<string, Entry>;
  /** Values held by all the counts together. */
  values: number;
}

/** Counts kept per detector. */
export const MAX_ENTRIES = 20_000;
/** Values kept per detector: twenty thousand clients could otherwise hold a thousand each. */
export const MAX_ALL_VALUES = 200_000;

export function createEntries(): Entries {
  return { byKey: new Map(), values: 0 };
}

function forget(entries: Entries, key: string): void {
  entries.values -= entries.byKey.get(key)?.values.size ?? 0;
  entries.byKey.delete(key);
}

/** The count of `key`, new when its window is over; a window starts at the first use. */
export function entryOf(entries: Entries, key: string, windowMs: number, now: number): Entry {
  const known = entries.byKey.get(key);
  if (known && known.until > now) {
    entries.byKey.delete(key);
    entries.byKey.set(key, known);
    return known;
  }
  forget(entries, key);
  const entry = { until: now + windowMs, hits: 0, values: new Set<number>() };
  entries.byKey.set(key, entry);
  while (entries.byKey.size > MAX_ENTRIES) forgetOldest(entries);
  return entry;
}

/** Notes a value under a count that was just used, and makes room for it. */
export function addValue(entries: Entries, entry: Entry, value: number): void {
  const before = entry.values.size;
  entry.values.add(value);
  entries.values += entry.values.size - before;
  while (entries.values > MAX_ALL_VALUES) forgetOldest(entries);
}

function forgetOldest(entries: Entries): void {
  const { value: oldest } = entries.byKey.keys().next();
  if (oldest !== undefined) forget(entries, oldest);
}
