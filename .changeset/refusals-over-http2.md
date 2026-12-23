---
"pengesa": patch
---

Security: over HTTP/2, a `blockResponse` with a header such as `Content-Type`, in capitals, made the refusal fail and the request went on to the application. Header names are now taken in any case.
