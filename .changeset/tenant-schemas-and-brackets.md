---
"pengesa": patch
---

`tenant.sink`: a table named with its schema in `tables` or `ignore` (`sales.invoices`) is now matched; before, such an entry matched nothing in SQL and nothing said so. Tables in brackets are reported as unsure, `||` right before another operator is read as OR in MySQL, and a query that surely leaves the tenant is refused also when an unsure one comes before it.
