import type { SecurityEvent } from '@pengesa/core';

/** Clients followed at a time; the one heard from longest ago goes first. */
export const MAX_CLIENTS = 1_000;
/** Events kept per client, the latest ones. */
export const MAX_EVENTS = 30;

/** What one client was reported for lately. */
export interface Group {
  events: { at: number; event: SecurityEvent }[];
  /** Events since the model last read this group. */
  fresh: number;
  /** Fresh events it takes to ask again. */
  needed: number;
  /** The call in progress. */
  asking: Promise<void> | undefined;
  /** Judged already: nothing more is read until then. */
  heldUntil: number;
}

/** The reported events of the last few minutes, by client. Memory only and bounded. */
export class Groups {
  readonly #byClient = new Map<string, Group>();
  readonly #windowMs: number;
  readonly #needed: number;

  constructor(windowMs: number, needed: number) {
    this.#windowMs = windowMs;
    this.#needed = needed;
  }

  /** The group of `client` without the events that are too old. */
  get(client: string, now: number): Group | undefined {
    const group = this.#byClient.get(client);
    if (!group) return undefined;
    group.events = group.events.filter(({ at }) => now - at < this.#windowMs);
    // Quiet for a whole window: what comes next is a new story.
    if (!group.events.length) Object.assign(group, { fresh: 0, needed: this.#needed });
    return group;
  }

  add(client: string, event: SecurityEvent, now: number): Group {
    const known = this.get(client, now);
    const group = known ?? {
      events: [],
      fresh: 0,
      needed: this.#needed,
      asking: undefined,
      heldUntil: 0,
    };
    group.events = [...group.events, { at: now, event }].slice(-MAX_EVENTS);
    group.fresh++;
    this.#byClient.delete(client);
    this.#byClient.set(client, group);
    const oldest = this.#byClient.keys().next().value;
    if (this.#byClient.size > MAX_CLIENTS && oldest !== undefined) this.#byClient.delete(oldest);
    return group;
  }
}
