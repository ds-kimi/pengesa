---
"pengesa": minor
---

`queryShape(sql, dialect)` gives a query with its data taken out: literals and placeholders become `?`, a list of values becomes `(?)`, and comments, case and spacing are normalised. It works for Postgres, MySQL and SQLite, and returns `undefined` for a query it cannot read.
