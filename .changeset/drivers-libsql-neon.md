---
'pengesa': minor
---

Two more database drivers are hooked: `@libsql/client` (`execute`, `batch`, `executeMultiple`, `migrate`, on clients and transactions of every transport) and `@neondatabase/serverless` (`Pool` and `Client` like `pg`, and the queries of `neon()` when they are awaited). Both work through the automatic hook and through `guard()`.
