---
"pengesa": patch
---

Requests are read faster: a list of trusted proxies is parsed once and not for each request, long form fields and query values are decoded by the platform, and the readings of a path are made once for all limits, `restrict` and `allow` entries.
