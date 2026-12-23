---
'pengesa': minor
---

`guard(new PrismaClient())` checks the raw queries of Prisma 5, 6 and 7, with or without a driver adapter: `$queryRaw`, `$queryRawUnsafe`, `$executeRaw` and `$executeRawUnsafe`, in transactions and on clients made with `$extends` as well. Before, Prisma 5 and 6 without an adapter were not checked at all. `pengesa doctor` gives the line to write.
