import type { WindowCounts } from './store.ts';

/** Stores `counts` as the most recently used key and evicts the oldest past `maxKeys`. */
export function touch(
  entries: Map<string, WindowCounts>,
  key: string,
  counts: WindowCounts,
  maxKeys: number,
): void {
  entries.delete(key);
  entries.set(key, counts);
  while (entries.size > maxKeys) {
    const oldest = entries.keys().next().value;
    if (oldest === undefined) break;
    entries.delete(oldest);
  }
}
