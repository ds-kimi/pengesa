import type { RateLimitStore } from '../../ratelimit/store.ts';
import { patience } from './patience.ts';
import { timesTeller } from './times.ts';

/**
 * `store`, which holds a request for 2.5 seconds at most, and only the first
 * ones of an outage.
 */
export function patientStore(
  store: RateLimitStore,
  onError: (error: unknown) => void = () => {},
): RateLimitStore {
  const ask = patience();
  const tell = timesTeller(onError);
  return {
    hit: (key, windowMs, now, times = 1) => {
      const counts = ask(() => store.hit(key, windowMs, now, times));
      return 'then' in counts ? counts.then((later) => tell(later, times)) : tell(counts, times);
    },
    peek: (key, windowMs, now) => ask(() => store.peek(key, windowMs, now)),
    reset: (key) => store.reset(key),
    close: () => store.close(),
  };
}
