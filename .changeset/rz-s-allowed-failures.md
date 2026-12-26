---
'pengesa': patch
---

`count: 'failures'` no longer counts a failed response on a path that an `allow` entry takes out of the rate limits: missing images there could lock a visitor out of the login.
