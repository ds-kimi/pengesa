---
"pengesa": patch
---

A byte order mark in the middle of an escaped value (`x%EF%BB%BF' OR 1=1`) no longer hides it from the sink checks. The application keeps the mark, and pengesa dropped it.
