---
"pengesa": patch
---

The MongoDB check reads the values of a request once for all the calls of that request, and a value is looked at as base64 without being decoded when it cannot hold text. Same answers, less time per request.
