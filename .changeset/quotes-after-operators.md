---
'pengesa': patch
---

Security, `sqli.sink` on MySQL and SQLite: a query with a backtick right after an operator (``a=`b` ``), or MySQL's `/*!40001 ... */*`, no longer hides an injection in the rest of the query. On every database, values of one character that move the quotes for each other (`'`, `-`, `'` in three strings) are found.

Security, `sqli.sink` through a `mysql2` pool: a connection that runs with `NO_BACKSLASH_ESCAPES` checks again a query the pool passed on the default.
