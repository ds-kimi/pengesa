---
"pengesa": patch
---

`pengesa forge report` and `forge map --changed` no longer count a way in as watched by a detector that never sees its calls, such as one for queries on a route that only starts a command. A backslash in the name of an app no longer lets a tag into `report.md`.
