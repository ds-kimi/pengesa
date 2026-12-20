---
'pengesa': minor
---

New `deny.userAgents` option: case-insensitive user-agent substrings and the named groups `group:ai-crawlers` and `group:seo-crawlers`, refused under the new stable rule `ua.deny`. `/robots.txt` and `/.well-known/*` are always served. An unknown group is a config error at startup.
