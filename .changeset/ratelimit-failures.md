---
'pengesa': minor
---

`rateLimits[].count: 'failures'` counts a request only when its response status is 400 or more (login brute force), on Node and in the Next guards' `rateLimit`. Elsewhere it is a config error at start-up.
