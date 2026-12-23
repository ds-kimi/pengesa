---
"pengesa": patch
---

`shell.sink` no longer reports a backslash that the shell takes as text: a value such as `C:\app` or `\d+`, put between double quotes in a command. One in front of `$`, a backquote, a double quote or another backslash is reported as before.
