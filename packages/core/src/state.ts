import { STATE_KEY } from './version.ts';

/** How far a hook got. "active" only once a real call passed through it. */
export type HookStatus = 'not-on-disk' | 'installed' | 'active';

export interface HookRecord {
  name: string;
  status: HookStatus;
  calls: number;
  /** Copies of the hooked package found on disk, when more than one is counted. */
  copies?: number;
  /** How many of those copies a call went through. */
  copiesSeen?: number;
}

/**
 * State shared by every copy of pengesa loaded in the same realm. Bundlers can
 * load two copies; both reach this object through a registered symbol.
 */
export interface SharedState {
  /** Version of the copy that created the state. */
  readonly version: string;
  readonly hooks: Map<string, HookRecord>;
  readonly counters: Map<string, number>;
  /** Free slots for other layers (context store, installed config...). */
  readonly slots: Map<string, unknown>;
}

export function sharedState(version: string): SharedState {
  const g = globalThis as unknown as Record<symbol, SharedState | undefined>;
  let state = g[STATE_KEY];
  if (!state) {
    state = { version, hooks: new Map(), counters: new Map(), slots: new Map() };
    Object.defineProperty(globalThis, STATE_KEY, {
      value: state,
      enumerable: false,
      configurable: false,
      writable: false,
    });
  }
  return state;
}

export function count(state: SharedState, name: string, by = 1): void {
  state.counters.set(name, (state.counters.get(name) ?? 0) + by);
}
