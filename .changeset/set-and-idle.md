---
'pengesa': patch
---

More settings that protect nothing are now said:

- At start-up and in `doctor`: `waves.block` without `rules['wave.scan']: 'block'`, and the other way round; `tenant.sink` set to `'block'` without `tenant`.
- In `doctor`: `tenant`, `deny.users` and limits by user when no request called `setTenant()` or `setUser()`; a rule set to `'block'` that nothing asks in this app (`nosqli.sink` with no MongoDB driver, a Next.js rule elsewhere, a request rule after `install()` alone); `code.sink` where `eval` is not hooked; a database client that pengesa has no hook for, such as `mssql` or Prisma without a driver adapter.
- On Edge and in front of a Fetch server: the settings that only a Node server applies, and, once, that the address of a client is not known where a limit or a list needs it.

`app.use(pengesa)` and `app.register(pengesa)`, without the call, now say so instead of listing the keys of the request as unknown options.
