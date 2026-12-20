---
'pengesa': minor
---

New `outbound.allow` option: the hosts the app may connect to (names, `*.example.com`, `host:port`). A connection to any other host is reported under the new stable rule `outbound.deny`, and refused before it opens when that rule blocks; on Node for `http`, `https`, `fetch` and `net.connect`, and in the `fetch` of `pengesa/fetch`. `pengesa doctor` lists the outbound hosts the running app connected to and the ones the list does not cover.
