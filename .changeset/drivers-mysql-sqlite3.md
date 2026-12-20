---
'pengesa': minor
---

Two more database drivers are hooked: the classic `mysql` (connections, pools and clusters, `query`) and `sqlite3` (`prepare`, `run`, `get`, `all`, `each`, `map`, `exec`). Both are checked through the automatic hook and through `guard()`, and appear in the hook report.
