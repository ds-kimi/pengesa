---
'pengesa': minor
---

A request refused by a rate limit is answered `429 Too Many Requests` with `Retry-After`, `RateLimit` and `RateLimit-Policy` headers, in every adapter and in `guardRoute`. Other blocks keep 403. `blockResponse` receives the `status` and `responseHeaders` pengesa would have used.
