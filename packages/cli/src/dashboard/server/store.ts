import type { SecurityEvent } from '@pengesa/core';

export interface StoredEvent {
  /** Order of arrival, used as the anchor of the event on the page. */
  id: number;
  event: SecurityEvent;
}

export interface EventStore {
  all(): readonly StoredEvent[];
  add(events: readonly SecurityEvent[]): void;
  /** Called after each `add`; returns the function that unsubscribes. */
  subscribe(listener: () => void): () => void;
}

/**
 * Events in memory, oldest dropped past `max`: the dashboard is a window on
 * recent traffic, and the file stays the record.
 */
export function createStore(max = 5000): EventStore {
  const events: StoredEvent[] = [];
  const listeners = new Set<() => void>();
  let next = 1;
  return {
    all: () => events,
    add(list) {
      if (!list.length) return;
      for (const event of list) events.push({ id: next++, event });
      if (events.length > max) events.splice(0, events.length - max);
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
