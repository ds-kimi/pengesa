---
'pengesa': patch
---

A detector that returns a value of the request still blocks when that value cannot be written as text: `{"role":{"toString":1}}` lost the find, and the request passed.
