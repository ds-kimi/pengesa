---
"pengesa": minor
---

`pengesa/judge`, an optional entry: a language model reads what the rules and your detectors reported and let through, one client at a time, and can have a client that is attacking refused for a while (new preview rule `judge.hold`, in this instance only). It is passed in with the new `reviewer` option of `install` and the Node adapters. Without it nothing changes: no other part of pengesa imports it, and a request nobody reported never reaches it.
