---
"pengesa": patch
---

Security: `shell.sink` did not look at the line of a shell started as `sh -c - <line>`, `bash -oc pipefail <line>`, `bash -oec pipefail <line>` or `bash -rcfile <file> -c <line>`. It read the word before it.
