---
'pengesa': patch
---

Security, denial of service: a value of 20 kB that starts with `<%` no longer holds the event loop for more than a second in `ssti.request`.

`cve.2025-29927`, `cve.2025-55182` and `doctor`: canaries and release candidates that came out before the fix count as vulnerable. `probe.server-tools` no longer flags `/docs/manager/html5-forms`.
