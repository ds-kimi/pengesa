---
"pengesa": patch
---

Fix a bypass in block mode: an outbound connection or a file access that was refused went through when the application tried it again in the same request, for example with an HTTP client that retries. It affected `ssrf.sink`, `path.sink` and `outbound.deny`.
