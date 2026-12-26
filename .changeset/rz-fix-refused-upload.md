---
"pengesa": patch
---

A client that is refused while it still uploads gets the 403 or 429, no longer a connection error. The rest of its body is read and thrown away before the connection is closed, for at most 30 seconds, 5 seconds without a byte, or 100 MB.
