---
'pengesa': minor
---

Code injection at the sink (Node): code compiled by `Function` (also `fn.constructor`) and `vm` (`Script`, `runInContext`, `runInNewContext`, `runInThisContext`, `compileFunction`) is reported under the new preview rule `code.sink` when a request value in it leaves its string, template text or comment, or adds tokens. `install(config, { hooks: { eval: true } })` also checks `eval` (opt-in: it makes every direct `eval` indirect); `hooks: { code: false }` leaves `Function` and `vm` alone. New preview request rule `code.request` flags the usual shapes.
