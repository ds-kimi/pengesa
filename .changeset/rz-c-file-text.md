---
"pengesa": patch
---

A `file` detector is told the file that `fs` opens when a path is given as the text `file:/../key`. On Windows it was not asked at all, and the file was read.
