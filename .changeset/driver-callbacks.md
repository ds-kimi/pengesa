---
"pengesa": patch
---

Security: calls made in the callback of a `pg`, `mysql2`, `mysql` or `sqlite3` query were not checked, or were compared with another request. This held for queries, files, commands and connections alike. Applications that only `await` their queries were not affected. Also checked now: `sql.batch()` and lists of fragments in postgres.js, `mysql.raw()` values, `pg-query-stream`, `pg.native`, `sql.transaction()` of a guarded `neon()`, and in MongoDB `arrayFilters`, `cursor.filter()`, `aggregate().match()`, bulk operations, `db.command()`, `db.aggregate()` and `client.bulkWrite()`.

An event of `input.untracked` now says which limit was met, and the option that raises it when there is one.
