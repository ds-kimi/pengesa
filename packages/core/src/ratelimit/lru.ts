/** Stores `counts` as the most recently used key and evicts the oldest past `maxKeys`. */
export function touch<T>(entries: Map<string, T>, key: string, counts: T, maxKeys: number): void {
  entries.delete(key);
  entries.set(key, counts);
  while (entries.size > maxKeys) {
    const oldest = entries.keys().next().value;
    if (oldest === undefined) break;
    entries.delete(oldest);
  }
}
