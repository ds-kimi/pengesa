---
"pengesa": patch
---

`nosqli.sink` finds an operator in a parameter that holds JSON also when a blank stands before it (`?filter=%20{"role":{"$ne":"x"}}`), when it is percent-encoded once more, and in base64 with a byte that is not UTF-8.
