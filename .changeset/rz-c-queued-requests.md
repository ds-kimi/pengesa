---
"pengesa": patch
---

An outbound request that waited in an agent of `node:http` with `maxSockets` is checked for the request that made it. Its connection was opened, and checked, on behalf of the one before it.
