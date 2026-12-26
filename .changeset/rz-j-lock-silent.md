---
'pengesa': patch
---

`forge check --changed` said nothing when a dangerous call of one route was added to many others at once, or when one of two routes with the same name lost its check. Both are asked about now.
