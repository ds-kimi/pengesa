import { web } from '../../web.ts';
import type { EventSink } from '../sink.ts';
import { createQueue, type Send, startTimer } from './queue.ts';

export interface BatchOptions {
  /** Most events sent at once. Default 50. */
  maxBatch?: number;
  /** Longest wait before a partial batch is sent, in ms. Default 1000. */
  flushMs?: number;
  /**
   * Most events held while sends are slow or failing. Past it, new events
   * are dropped and counted rather than held, so a dead endpoint costs a
   * bounded amount of memory. Default 1000.
   */
  maxQueue?: number;
  /** Failed sends and dropped events. Default: `console.error`. */
  onError?: (error: unknown) => void;
}

/** A sink that queues events and sends them in the background. */
export interface BatchedSink extends EventSink {
  /**
   * Sends everything queued and resolves when the queue is empty. On a
   * serverless platform, call it before the response ends (`waitUntil`),
   * or a frozen instance keeps its queue until the next request.
   */
  flush(): Promise<void>;
  /** Events dropped so far because the queue was full. */
  readonly dropped: number;
}

/**
 * Wraps `send` into an event sink whose `write` only queues. Requests never
 * wait for the network or the disk, whatever the endpoint does. A batch
 * that fails is reported through `onError` and not retried.
 */
export function batchSink(name: string, send: Send, options: BatchOptions = {}): BatchedSink {
  const { flushMs = 1000 } = options;
  // Nothing is past `Number(undefined)`: the queue would grow for as long as the endpoint is down.
  const maxQueue = Number.isNaN(options.maxQueue ?? 1000) ? 1000 : (options.maxQueue ?? 1000);
  // A batch of none, or of `Number(undefined)`, would be sent for ever.
  const maxBatch = Math.max(1, Math.floor(options.maxBatch ?? 50) || 50);
  const onError = options.onError ?? ((error: unknown) => web.console.error('[pengesa]', error));
  const { queue, run } = createQueue(name, send, maxBatch, onError);
  return {
    name,
    get dropped() {
      return queue.dropped;
    },
    write(event) {
      if (queue.events.length >= maxQueue) queue.dropped++;
      else queue.events.push(event);
      if (queue.events.length >= maxBatch) void run();
      else startTimer(queue, run, flushMs);
    },
    async flush() {
      while (queue.events.length || queue.sending) await run();
    },
  };
}
