---
"pengesa": patch
---

Security: `restrict`, rate limits, request rules and detectors that go by path could be walked around with `/api//../admin` in front of Hono and other handlers that read the address with `new URL()`, and with `GET *admin` in front of Fastify 4. Both are now read as the router reads them.
