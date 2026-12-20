---
'pengesa': patch
---

An `allow` entry with an `ip` while `trustProxy` is off now adds a startup warning and a `doctor` warning: behind a proxy every client has the proxy's address, so the entry matches them all. Without `rules`, the warning says every rule, sink rules included, is skipped. The config is still accepted.
