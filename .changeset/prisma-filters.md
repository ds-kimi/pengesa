---
'pengesa': minor
---

`guard(new PrismaClient())` also reads the filters of calls on models: `where`, `having`, `cursor`, and those on relations that a call reads or writes. An operator that the request put where the application expected a text, such as `{ "not": "" }` or `{}` for a password, is reported as `nosqli.sink`, and refused when that rule is set to `'block'`. An operator inside something named a filter is reported and never blocked. In `pengesa doctor`, a Prisma client that did not go through `guard()` is named even when its adapter is hooked.
