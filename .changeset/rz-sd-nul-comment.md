---
"pengesa": patch
---

A NUL character in a comment of an SQLite query is reported by `sqli.sink`, and `onlyQueries` refuses the query. SQLite stops reading there, so `-- by ${name}` followed by the `WHERE` on the next line returned every row.
