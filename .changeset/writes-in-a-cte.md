---
"pengesa": patch
---

Security: the tenant check and detectors did not see the table of a `DELETE`, `UPDATE` or `INSERT` inside a `WITH`. Such a query is now reported, like every other one with a CTE.
