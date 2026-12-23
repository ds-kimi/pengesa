---
"pengesa": patch
---

Security: `sqli.sink` finds more values that are harmless alone and an attack together: two in one string, `x'` and `'7` around a `WHERE` that they turn into text, and a lone `#` in MySQL. A quote and a comma sent as two settings of a CSV import are no longer reported.
