---
"pengesa": patch
---

Security: the inventory behind `pengesa routes` was kept in memory in production too, where nothing reads it, with parameter names and JSON keys of any length. A client could fill the memory of a server with them. It is now kept only where a status file is written, and names are cut to what a program would use.

`pengesa routes` no longer shows tokens and addresses that stand in a path or in place of a name, and paths a scanner guessed no longer keep the routes of the application out.
