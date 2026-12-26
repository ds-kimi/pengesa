---
'pengesa': patch
---

pengesa now says at start when a setting changes nothing: `ip.deny`, `ip.restrict`, `user.deny` or `ua.deny` on `block` with an empty list, a rate limit with no method or a window under a second (`window: 60`), an `allow` entry with an empty list of rules or the id of a detector that was not passed. It also says that an `allow` entry for `0.0.0.0/0` skips everything.
