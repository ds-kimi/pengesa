---
"pengesa": patch
---

`blockResponse` can answer 204, 205 or 304 in `pengesa/fetch`, `pengesa/hono` and `withPengesa`. The blocked request ended in a `TypeError`, a 500 for the client, because `Response` takes no body with these.
