---
"pengesa": patch
---

Security: `shell.sink` did not look at the line of a shell started as `sh -c - <line>` or `bash -oc pipefail <line>`. It read the word before it.
