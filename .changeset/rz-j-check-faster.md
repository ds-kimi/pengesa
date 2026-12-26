---
'pengesa': patch
---

`forge check --changed` and `forge report` are faster in an app with many routes and detectors: a file is read once, and the routes of a detector are compiled once.
