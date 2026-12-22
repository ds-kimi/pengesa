import { AsyncLocalStorage } from 'node:async_hooks';
import type { EventSink } from '@pengesa/core';
import { state } from '../runtime/runtime.ts';

const QUIET = 'node.detectors.quiet';

/** The one store that marks pengesa's own work, shared by every copy. */
function quietStore(): AsyncLocalStorage<true> {
  const slots = state().slots;
  let store = slots.get(QUIET) as AsyncLocalStorage<true> | undefined;
  if (!store) {
    store = new AsyncLocalStorage<true>();
    slots.set(QUIET, store);
  }
  return store;
}

/** True while an event is being written. */
export function isQuiet(): boolean {
  return quietStore().getStore() === true;
}

/** Runs `work`, and what it starts, out of the detectors' sight. */
export function quietly<T>(work: () => T): T {
  return quietStore().run(true, work);
}

/**
 * The same sinks, with their own calls out of the detectors' sight. An
 * event about a file or a connection is itself written to a file or sent
 * to a host: seen by the detector that caused it, it would cause the next.
 */
export function quietSinks(sinks: readonly EventSink[]): EventSink[] {
  return sinks.map((sink) => ({
    name: sink.name,
    write: (event) => quietly(() => sink.write(event)),
  }));
}
