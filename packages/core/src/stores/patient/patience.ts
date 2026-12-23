import { inTime, monotonicNow } from '../../engine/budget.ts';
import { PengesaError } from '../../errors.ts';
import type { WindowCounts } from '../../ratelimit/store.ts';

type Counts = WindowCounts | Promise<WindowCounts>;

/** A failure that took this long held a request, whether pengesa or the store's client gave up. */
const SLOW_MS = 1_000;
/** Slow failures in a row before the store is left alone, and for how long. */
const SLOW_IN_A_ROW = 3;
const REST_MS = 5_000;

const RESTING =
  'the rate-limit store did not answer and is left alone for a few seconds; the request went on without it';

/**
 * Asks a store, and gives up on one that does not answer. In an outage every
 * request would wait for it, so after a few slow failures the next ones are
 * refused at once; then a single one asks again.
 */
export function patience(): (call: () => Counts) => Counts {
  let slow = 0;
  let restUntil = 0;
  const failed = (started: number, error: unknown): never => {
    const now = monotonicNow();
    slow = now - started >= SLOW_MS ? slow + 1 : 0;
    if (slow >= SLOW_IN_A_ROW) restUntil = now + REST_MS;
    throw error;
  };
  return (call) => {
    const started = monotonicNow();
    if (slow >= SLOW_IN_A_ROW) {
      if (started < restUntil) throw new PengesaError('PENGESA_STORE', RESTING);
      // The others stay away until this one knows.
      restUntil = started + REST_MS;
    }
    const answer = call();
    // A store in memory answers at once and needs no timer.
    if (!('then' in answer)) return answer;
    return inTime(answer, 'PENGESA_STORE', 'the rate-limit store').then(
      (counts) => {
        slow = 0;
        return counts;
      },
      (error) => failed(started, error),
    );
  };
}
