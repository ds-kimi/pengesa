---
"pengesa": patch
---

An event no longer shows a password that stands inside the value of another field: in an object (`{"user":{"password":"..."}}`), in JSON held as a text by other JSON, in the query of an address, or behind a word such as `error:`. Only a field at the top was masked.
