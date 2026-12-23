import type { RateLimitStore } from '../../ratelimit/store.ts';
import { patience } from './patience.ts';

/** `store`, which holds a request for 2.5 seconds at most, and only the first ones of an outage. */
export function patientStore(store: RateLimitStore): RateLimitStore {
  const ask = patience();
  return {
    hit: (key, windowMs, now, times) => ask(() => store.hit(key, windowMs, now, times)),
    peek: (key, windowMs, now) => ask(() => store.peek(key, windowMs, now)),
    reset: (key) => store.reset(key),
    close: () => store.close(),
  };
}
