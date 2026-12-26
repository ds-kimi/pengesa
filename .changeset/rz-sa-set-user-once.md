---
"pengesa": patch
---

A request that calls `setUser` twice for the same user, in a middleware and in a guard for one, counts once against the rate limits with `key: 'user'`.
