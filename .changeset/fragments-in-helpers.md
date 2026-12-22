---
"pengesa": patch
---

Security: with postgres.js 3, `sql.unsafe()` given as a value of a helper (`sql({ total: sql.unsafe(text) })`) or nested more than eight fragments deep, as in a `WHERE` folded from a list, was not read. It now is. The tenant check no longer misses a filter written that deep.
