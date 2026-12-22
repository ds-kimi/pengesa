---
'pengesa': patch
---

Security: `node:sqlite` is now hooked on Node 22 and 24 as on Node 26. Before, its queries were checked there only when the database was passed to `guard()`, and neither the start-up line nor `pengesa doctor` said so. The experimental warning that some versions of Node 22 print is given when the application makes its first query.
