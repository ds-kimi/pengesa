---
"pengesa": patch
---

Security: an `allow` entry no longer opens another route.

An entry for `/health` also matched `/%68ealth`, `/%2568ealth` and `//health`. Express gives the first to a route such as `/:slug`, and Express, Fastify and Hono give the two others to a catch-all, so every rule was off there. The entry now matches the path as a router compares it. `/caf%C3%A9` still matches an entry for `/café`.
