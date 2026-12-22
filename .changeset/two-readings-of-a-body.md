---
'pengesa': patch
---

Security, every sink rule: more bodies are read the way the application reads them. JSON in big-endian UTF-16 under `charset=utf-16`, several charsets or several types in one `Content-Type`, a charset under a type that is not textual, a `zstd` body, and multipart bodies that undici and busboy accept although they are not well formed.

Security, every sink rule: a payload in one entry of `X-Forwarded-For` (`req.ip`) or before the port of `Host` (`req.hostname`), and in a dotted field name, is found.

`cve.2025-55182`: on a version known to be open, a form that is too large to inspect is reported when its type has a boundary, as every real one does.
