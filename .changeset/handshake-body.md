---
"pengesa": patch
---

Security: recent versions of Node let an `upgrade` listener read the body of the handshake. What it did there was not checked.
