---
"pengesa": patch
---

`fileSink()` on Windows no longer loses an event, with an EPERM, when several workers start a new file at the same time.
