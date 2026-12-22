---
"pengesa": minor
---

`pengesa doctor` says which detection rules block and which only report, and prints the lines to paste. `mode: 'block'` alone turns on no detection rule, and it used to answer `ok: mode block`: it is now a warning (exit code 1), also on the start-up line and the dashboard. `init`, the README and the press kit say the same.
