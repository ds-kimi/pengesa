import { createEntries, NOBODY } from './entries.ts';
import { scopeOf } from './scope.ts';

/** Counts kept between calls. Nothing is kept past its window. */
export interface MemoryScope {
  /** Counts one more use of `key`; returns the uses in this window. */
  hit(key: string, windowMs: number): number;
  /** Notes `value` under `key`; returns how many different values this window has seen. */
  seen(key: string, value: string, windowMs: number): number;
}

/**
 * What a detector remembers, about the client being served: its user, else
 * its address (the /64 of an IPv6 one). Kept in this process only, and bounded: under a flood of
 * clients the ones not seen for longest are forgotten. One client starts at
 * most 5,000 counts for each length of window; what it starts after that is one count. Jobs
 * and requests whose address is not known are not one client: no such limit.
 */
export interface DetectorMemory extends MemoryScope {
  /** The same counts over every client. */
  readonly everyone: MemoryScope;
}

/** The memory of one detector: `of(client)` is what its check is given. */
export function createMemory(now: () => number): { of(client?: string): DetectorMemory } {
  const entries = createEntries();
  return {
    of(name) {
      // A client's name starts with `:`, so none can be called "everyone".
      const client = name === undefined ? NOBODY : `:${name}`;
      const everyone = scopeOf(entries, '', now, client);
      return { ...scopeOf(entries, client, now), everyone };
    },
  };
}
