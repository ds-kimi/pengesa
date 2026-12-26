---
"pengesa": patch
---

A segment that a handler cuts out of `new URL(req.url).pathname` without decoding it is now looked for as it stands there, with `"` written `%22`.
