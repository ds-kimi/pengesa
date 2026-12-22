---
'pengesa': patch
---

Security, `nosqli.sink`: an operator is still recognised when a Mongoose schema changed the constant under it (`lowercase`, `trim`, `Decimal128`, `Long`), and when an update is sent as a pipeline (`$addFields`, `$replaceWith`, `$project`).

Security, `tenant.sink` and `ownedBy`: the rows of a MySQL bulk insert (`VALUES ?`), `INSERT` without `INTO`, SQLite's `UPDATE OR IGNORE` and `XOR` are read. Right queries are no longer refused: a MongoDB filter with an `ObjectId`, a MySQL index hint, a `??` before the tenant. `tenant_id = CAST($1 AS uuid)` and other calls are reported as unsure instead of refused.
