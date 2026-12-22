---
"pengesa": patch
---

Security, `ssrf.sink` and `shell.sink`: a request that led the application through more than 32 redirects, or to a name with more than 64 addresses, could then reach an internal address without a check.

A value the application splits on spaces into the arguments of a program is also checked when it has more than 64 words, or two spaces in a row.
