---
"pengesa": patch
---

Security: a detector was asked once per request about a file, a host or a repeated query. Asked before `setUser`, before `setTenant` or before the body had arrived, its answer was kept for what came after. It is now asked again when one of them changes.
