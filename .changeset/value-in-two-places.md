---
"pengesa": patch
---

Security: `sqli.sink` missed an injection when the application writes one value to two places of a query (`name='${q}' OR email='${q}'`) and the value holds the text between them. All three dialects were affected.
