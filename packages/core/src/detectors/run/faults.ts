/** Errors in a row after which a detector is switched off until restart. */
export const MAX_FAULTS = 20;
/** One detector is reported at most this often. */
const REPORT_EVERY_MS = 60_000;

/** The errors of one detector. */
export interface Faults {
  /** True once it is switched off. */
  readonly off: boolean;
  failed(error: unknown): void;
  passed(): void;
}

/**
 * Counts the errors of one detector. A broken check must cost neither the
 * request nor a log line per call: it is reported once a minute, and one
 * that never works is switched off, with a line that says so.
 */
export function createFaults(
  id: string,
  now: () => number,
  onError: (error: unknown) => void,
): Faults {
  let row = 0;
  let reportedAt = Number.NEGATIVE_INFINITY;
  return {
    get off() {
      return row >= MAX_FAULTS;
    },
    passed() {
      row = 0;
    },
    failed(error) {
      row++;
      const text = error instanceof Error ? error.message : String(error);
      if (row >= MAX_FAULTS) {
        onError(
          new Error(
            `detector ${id} failed ${MAX_FAULTS} times in a row and is off until restart: ${text}`,
          ),
        );
      } else if (now() - reportedAt >= REPORT_EVERY_MS) {
        reportedAt = now();
        onError(new Error(`detector ${id} failed, the call was let through: ${text}`));
      }
    },
  };
}
