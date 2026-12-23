---
"pengesa": patch
---

Rate limits: a guard that IPv6 walked around, and stores that do not answer.

- Next.js: `rateLimit` of `guardRoute` and `guardAction` counted every IPv6 address on its own, so a client with a /64 never reached the limit. It counts by /64 now, as `rateLimits` does.
- Next.js: a store that never answers held the guarded call for good. It is given up on after 2.5 seconds.
- During an outage of a shared store only the first counted requests wait, 2.5 seconds at most. After three slow failures the store is left alone for 5 seconds, then asked again.
- A `key` function of a rate limit that throws, or gives something else than a string, is reported once through `onError`: it counted nothing, in silence. An async one that failed could end the process.
