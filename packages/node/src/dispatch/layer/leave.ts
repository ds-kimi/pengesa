import type { EventEmitter } from 'node:events';

const LEFT = ['aborted', 'close'];

/**
 * Hands the request over, then tells the handler again that the client has
 * left if it did while the request layer was asking a slow store. The
 * handler was not there to hear it: a stream of events would go on for ever
 * for nobody, and a client can open as many as it likes.
 */
export function tellLeft(targets: readonly EventEmitter[], emit: () => boolean): () => boolean {
  const missed: Array<() => void> = [];
  const listening = targets.flatMap((target) =>
    LEFT.map((event) => {
      const note = () => void missed.push(() => target.emit(event));
      target.once(event, note);
      return () => target.off(event, note);
    }),
  );
  return () => {
    for (const stop of listening) stop();
    // After the handler has had its turn to listen, as Node does.
    if (missed.length) setImmediate(() => missed.forEach((tell) => void tell()));
    return emit();
  };
}
