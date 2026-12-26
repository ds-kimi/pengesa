---
'pengesa': patch
---

`forge map --changed` and `forge check --changed`: the command to copy never holds a route name that a shell would run (`$(...)`, a backtick), and a route name with a line break stays on one line.
