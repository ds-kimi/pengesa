import { forget, forgetOldest, forgetOver } from './forget.ts';

/** One count: its uses, and the values it has seen. */
export interface Entry {
  until: number;
  hits: number;
  /** Digests, never the values. */
  values: Set<number>;
  /** Who made it. */
  client: string;
}

/** One use of a count. */
export interface Use {
  client: string;
  windowMs: number;
  now: number;
}

/** The counts of one detector, the one used longest ago first. */
export interface Entries {
  readonly byKey: Map<string, Entry>;
  /** The keys each client made for one length of window, in the order it made them. */
  readonly made: Map<string, Set<string>>;
  /** Values held by all the counts together. */
  values: number;
  /** The key used last, so already at the end of `byKey`. */
  newest?: string;
  /** Where the search for the oldest count is, see `forgetOldest`. */
  oldest?: Iterator<string> | undefined;
}

/** Counts kept per detector. */
export const MAX_ENTRIES = 20_000;
/** Values kept per detector: twenty thousand clients could otherwise hold a thousand each. */
export const MAX_ALL_VALUES = 200_000;

/**
 * Counts one client can hold. One request can name twenty thousand coupons,
 * and would push out the count of the one it used before.
 */
export const MAX_OWN_ENTRIES = 5_000;

/** Stands for the clients nobody can name. They are many, so they have no share: it would run out for all. */
export const NOBODY = ':';

export function createEntries(): Entries {
  return { byKey: new Map(), made: new Map(), values: 0 };
}

/**
 * The count of `key`, new when its window is over; a window starts at the
 * first use. What a client starts past its share goes into one count.
 */
export function entryOf(entries: Entries, key: string, use: Use): Entry {
  const { client, windowMs, now } = use;
  const known = entries.byKey.get(key);
  if (known && known.until > now) {
    if (entries.newest === key) return known;
    entries.byKey.delete(key);
    entries.byKey.set(key, known);
    entries.oldest = undefined;
    entries.newest = key;
    return known;
  }
  forget(entries, key);
  forgetOver(entries, client, now);
  const own = entries.made.get(client) ?? new Set();
  const rest = `* ${client}`;
  const isFull = own.size >= MAX_OWN_ENTRIES && client !== NOBODY;
  if (isFull && key !== rest) return entryOf(entries, rest, use);
  const entry = { until: now + windowMs, hits: 0, values: new Set<number>(), client };
  entries.byKey.set(key, entry);
  entries.newest = key;
  entries.made.set(client, own.add(key));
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
