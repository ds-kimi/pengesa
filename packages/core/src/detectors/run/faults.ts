/** Errors in a row after which a detector that never worked is switched off. */
export const MAX_FAULTS = 20;
/** One detector is reported at most this often, and tried again this often once it is off. */
const EVERY_MS = 60_000;

/** The errors of one detector. */
export interface Faults {
  /** True while it is switched off. */
  readonly off: boolean;
  failed(error: unknown): void;
  passed(): void;
}

/**
 * Counts the errors of one detector. A broken check must cost neither the
 * request nor a log line per call: it is reported once a minute, and one
 * that never worked is switched off, with a line that says so. One that
 * worked before stays on: then it is a request that makes it fail, and a
 * client could switch it off for everybody. For the same reason the other
 * is tried again once a minute.
 */
export function createFaults(
  id: string,
  now: () => number,
  onError: (error: unknown) => void,
): Faults {
  let row = 0;
  let worked = false;
  let offUntil = Number.NEGATIVE_INFINITY;
  let reportedAt = Number.NEGATIVE_INFINITY;
  return {
    get off() {
      return !worked && now() < offUntil;
    },
    passed() {
      worked = true;
    },
    failed(error) {
      const broken = !worked && ++row >= MAX_FAULTS;
      if (broken) offUntil = now() + EVERY_MS;
      // The line that says it is off is not held back by the ones before it.
      if (row !== MAX_FAULTS && now() - reportedAt < EVERY_MS) return;
      reportedAt = now();
      const text = error instanceof Error ? error.message : String(error);
      const what = broken
        ? `failed ${row} times and never worked: it is off, and tried again once a minute`
        : 'failed, the call was let through';
      onError(new Error(`detector ${id} ${what}: ${text}`));
    },
  };
}
