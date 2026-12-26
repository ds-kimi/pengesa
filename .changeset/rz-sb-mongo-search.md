---
"pengesa": patch
---

`tenant.sink` no longer reports a MongoDB `aggregate` that begins with `$geoNear`, `$vectorSearch` or `$search` and keeps to the tenant, in the filter of that stage or in the `$match` right behind it.
