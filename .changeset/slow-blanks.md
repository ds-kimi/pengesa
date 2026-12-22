---
"pengesa": patch
---

Security: a request with a very long run of spaces in one field could keep the server busy for seconds, in monitor mode as well. Upgrade if you run an earlier version. Also, the rule for CVE-2025-55182 now stays on for the Next.js 15.6 and 16.1 canaries that need it, and `pengesa doctor` warns about them.
