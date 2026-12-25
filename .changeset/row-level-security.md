---
"pengesa": minor
---

`tenant` works with the row-level security of Postgres: `tenant: { setting: 'app.tenant_id' }`. For each query of a request with a tenant, it checks that the connection was told that tenant at that moment, so a forgotten `set_config` or a value left on a pooled connection is reported. It also asks the database, outside every request, whether row-level security is on and holds the role of the app. Works with `pg`, Drizzle, Prisma's `pg` adapter, and `Pool` and `Client` of Neon. `pengesa doctor` lists what is open, with the SQL that repairs it.
