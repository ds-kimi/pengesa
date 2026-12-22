---
"pengesa": patch
---

`pengesa forge map` lists what it missed: Next.js routes in folders named `build`, `dist`, `out`, `vendor`, `coverage` or `.well-known`, or named through `pageExtensions`; routers and database handles imported from files it leaves out by name (`routes/public/`, `db.config.js`); a Fastify route kept in a variable; a router mounted under several paths, more than ten times, or with `koa-mount`; commands run through `promisify(exec)`; and queries on `(await getDb())`, `(db as any)` or a `query` taken out of its client. It gives `/**` to a route that takes the rest of a path, where `/*` watched one segment only, and no longer runs without end on routers that take each other. `pengesa/map.lock.json` sees what is added to a query with `+=` or `push`.
