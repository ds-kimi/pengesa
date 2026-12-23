import { AsyncLocalStorage } from 'node:async_hooks';
import type { EventSink } from '@pengesa/core';
import { state } from '../runtime/runtime.ts';

const QUIET = 'node.detectors.quiet';

/** The one store that marks pengesa's own work, shared by every copy. */
export function quietStore(): AsyncLocalStorage<true> {
  const slots = state().slots;
  let store = slots.get(QUIET) as AsyncLocalStorage<true> | undefined;
  if (!store) {
    store = new AsyncLocalStorage<true>();
    slots.set(QUIET, store);
  }
  return store;
}

/** True while an event is being written, also from the timer of a batch. */
export function isQuiet(): boolean {
  return quietStore().getStore() === true;
}

/**
 * The same sinks, with their own calls out of the detectors' sight. An
 * event about a file or a connection is itself written to a file or sent
 * to a host: seen by the detector that caused it, it would cause the next.
 * The checks of files and connections leave them alone as well.
 */
export function quietSinks(sinks: readonly EventSink[]): EventSink[] {
  const store = quietStore();
  return sinks.map((sink: EventSink & { flush?: () => Promise<void> }) => {
    // The application calls `flush()` on the sink it made, in the middle of a request.
    const flush = sink.flush?.bind(sink);
    if (flush && !Object.isFrozen(sink)) sink.flush = () => store.run(true, flush);
    return { name: sink.name, write: (event) => store.run(true, () => sink.write(event)) };
  });
}
