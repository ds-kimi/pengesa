import { PengesaError } from '../../errors.ts';
import type { WindowCounts } from '../../ratelimit/store.ts';

const IGNORED =
  'the rate-limit store ignores `times`, the fourth argument of `hit`: twenty calls in one tRPC batch count as one. See docs/guides/rate-limit-stores.md. This is said once.';

/** Says, the first time, that a store counted a batch as one: with a store written before `times`, nothing else would. */
export function timesTeller(
  onError: (error: unknown) => void,
): (counts: WindowCounts, times: number) => WindowCounts {
  let told = false;
  return (counts: WindowCounts, times: number): WindowCounts => {
    if (told || !(counts.current < times)) return counts;
    told = true;
    onError(new PengesaError('PENGESA_STORE', IGNORED));
    return counts;
  };
}
