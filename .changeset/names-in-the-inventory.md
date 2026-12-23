---
"pengesa": patch
---

Privacy: `pengesa routes --shapes` could list a query with a name the client chose when that name had letters beyond ASCII, was in the brackets of SQLite or SQL Server, came percent-encoded in a header, or was a key such as `ann@example.com`. Such a query is now left out, as the others with a name from the request are.
