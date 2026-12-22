---
'pengesa': patch
---

Security, `tenant.sink` and `ownedBy`: a refused query no longer runs when it is tried again in the same request, and a filter is no longer taken for one when it sits in the `ON` of an outer join, covers one side of a self join, or is followed by `OR` (`tenant_id = $1 AND a OR b` is now reported as unsure). Tables after a comma, `DELETE ... USING` and `MERGE` are seen. Correct queries with `&&` (MySQL), `==` or `=@name` (SQLite), `LEFT(...)` or an array in an `INSERT` are no longer refused.

Security, `nosqli.sink`: `$bitsAllClear` and its kind, `$sampleRate`, `$alwaysTrue`, the internal operators of MongoDB, values that a schema cast (`1.0`, dates, ids), and code in `$function` are now recognised, and quoted text in `$where` is left alone.

Security, every sink: a payload in a JSON value (`?filter={...}`) is found however many fields stand before it. A second dangerous call after a refusal by `input.untracked` is refused too.
