---
'pengesa': minor
---

Tenant isolation: with `tenant: { column, tables?, ignore? }` in the config and `setTenant(id)` in a request (Node), a SQL query on a checked table that does not filter the tenant column on that id, or an INSERT that does not set it, is reported under the new preview rule `tenant.sink` (pg, postgres.js, mysql2, SQLite, MongoDB filters). A query too complex to read is reported as unsure and never blocked. `withoutTenant(fn)` runs queries that span tenants on purpose.
