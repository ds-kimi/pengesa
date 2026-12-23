---
"pengesa": patch
---

Security: `nosqli.sink` finds a MongoDB operator sent as the name of a field, in an application that filters on `{ [field]: value }`: `?field=$comment&value=x` matched every document.
