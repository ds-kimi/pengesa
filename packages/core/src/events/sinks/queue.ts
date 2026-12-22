import { PengesaError, safely } from '../../errors.ts';
import { web } from '../../web.ts';
import type { SecurityEvent } from '../event.ts';

export type Send = (events: SecurityEvent[]) => Promise<void>;
export type OnError = (error: unknown) => void;

export interface Queue {
  events: SecurityEvent[];
  sending: Promise<void> | undefined;
  timer: unknown;
  dropped: number;
  reported: number;
}

// One send at a time: a slow endpoint then sees one request in flight, not
// one per event, and events reach it in order.
async function drain(queue: Queue, send: Send, max: number, onError: OnError): Promise<void> {
  while (queue.events.length) {
    const batch = queue.events.splice(0, max);
    try {
      await send(batch);
    } catch (error) {
      onError(error);
    }
  }
}

function reportDrops(name: string, queue: Queue, onError: OnError): void {
  if (queue.dropped === queue.reported) return;
  const count = queue.dropped - queue.reported;
  queue.reported = queue.dropped;
  onError(new PengesaError('PENGESA_SINK', `sink ${name}: queue full, ${count} events dropped`));
}

// Node keeps the process alive for a pending timer; a security log must not
// be the reason a script never exits. `flush()` is the way to wait for it.
export function startTimer(queue: Queue, run: () => Promise<void>, ms: number): void {
  if (queue.timer !== undefined) return;
  queue.timer = web.setTimeout(() => {
    queue.timer = undefined;
    void run();
  }, ms);
  (queue.timer as { unref?: () => void }).unref?.();
}

/** A queue and the function that empties it through `send`, at most `max` per call. */
export function createQueue(
  name: string,
  send: Send,
  max: number,
  report: OnError,
): { queue: Queue; run: () => Promise<void> } {
  const onError = safely(report);
  const queue: Queue = {
    events: [],
    sending: undefined,
    timer: undefined,
    dropped: 0,
    reported: 0,
  };
  const run = (): Promise<void> => {
    web.clearTimeout(queue.timer);
    queue.timer = undefined;
    reportDrops(name, queue, onError);
    queue.sending ??= drain(queue, send, max, onError).finally(() => {
      queue.sending = undefined;
    });
    return queue.sending;
  };
  return { queue, run };
}
