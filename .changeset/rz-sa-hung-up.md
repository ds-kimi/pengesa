---
"pengesa": patch
---

A client over a rate limit that hangs up while a shared store (Redis, KV) is asked no longer reaches the handler, over HTTP/1.1 and HTTP/2. The store in memory was not affected.
