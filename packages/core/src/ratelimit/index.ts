// Sliding-window rate limiting. The window is approximated from the current
// and previous fixed windows, which needs two counters per key whatever the
// traffic.
export { clientKey } from './key.ts';
export {
  type CompiledRateLimit,
  checkRateLimits,
  compileRateLimits,
  countFailures,
  type RateLimitHit,
} from './limiter.ts';
export { MemoryStore, type MemoryStoreOptions } from './memory.ts';
export {
  msUntilFree,
  type RateLimitStore,
  rollWindow,
  slidingCount,
  type WindowCounts,
  windowStartOf,
} from './store.ts';
