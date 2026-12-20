---
'pengesa': patch
---

`untrusted()` keeps the last 1,000 distinct texts marked in a request or job, dropping the oldest first, instead of refusing new marks once 1,000 values were kept. A job that marks rows one by one now has every row checked, and a digest over a few hundred users is checked up to its last row. A `pg` result and a mysql2 `[rows, fields]` pair are read as their rows, and class instances inside a marked value are skipped, so driver metadata is no longer marked. `untrusted()` also clears the record of the last query that passed, so the same query text is checked again against the new marks.
