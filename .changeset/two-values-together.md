---
"pengesa": patch
---

Security: two values that are harmless alone and an attack together are found in two more places: `;` and a command that the application puts in quotes, and `..` and a file name given to `path.join`. An upload sent as `image/png; charset=binary` is no longer read as text, which reported it under `input.untracked`. The tenant check reads `tenant_id = ($1)::uuid`, which it refused. A denied user of a WebSocket is reported once, not for every message.
