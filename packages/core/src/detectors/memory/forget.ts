import type { Entries } from './entries.ts';

/** Drops a count, with its values and its place in the share of a client. */
export function forget(entries: Entries, key: string): void {
  const known = entries.byKey.get(key);
  if (!known) return;
  entries.values -= known.values.size;
  entries.byKey.delete(key);
  entries.oldest = undefined;
  const own = entries.made.get(known.client);
  own?.delete(key);
  if (!own?.size) entries.made.delete(known.client);
}

/** Drops the counts `client` made whose window is over; the first one made ends first. */
export function forgetOver(entries: Entries, client: string, now: number): void {
  // A set allows its own keys to go while it is walked.
  for (const key of entries.made.get(client) ?? []) {
    if ((entries.byKey.get(key)?.until ?? 0) > now) return;
    forget(entries, key);
  }
}

/**
 * A new iterator walks over every key deleted before the oldest one, up to
 * tens of thousands for each count a flood pushes out. So one is kept from a
 * removal to the next, and dropped as soon as anything else leaves the map:
 * held for longer, it would keep each table the map has outgrown in memory.
 */
export function forgetOldest(entries: Entries): void {
  const keys = entries.oldest ?? entries.byKey.keys();
  const { value: oldest } = keys.next();
  if (oldest === undefined) return;
  forget(entries, oldest);
  entries.oldest = keys;
}
