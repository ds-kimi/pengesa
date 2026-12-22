import type { Entries } from './entries.ts';

/** Drops a count, with its values and its place in the share of a client. */
export function forget(entries: Entries, key: string): void {
  const known = entries.byKey.get(key);
  if (!known) return;
  entries.values -= known.values.size;
  entries.byKey.delete(key);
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

export function forgetOldest(entries: Entries): void {
  const { value: oldest } = entries.byKey.keys().next();
  if (oldest !== undefined) forget(entries, oldest);
}
