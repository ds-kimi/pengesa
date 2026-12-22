---
"pengesa": minor
---

Security: JSON sent with a form content type, or with a charset such as `utf-16`, is now read the way `request.json()` reads it. On handlers that call `request.json()` (Next.js, Hono, Fetch API servers) such a request got past every sink rule and past detectors that look at the body. Express and Fastify parse by content type and were not affected.

The `routes` of a detector also match when a parameter holds an encoded slash (`/orders/7%2Fx/refund`), which Express and Next.js hand to the same handler.
