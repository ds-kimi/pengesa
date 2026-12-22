---
"pengesa": patch
---

Security: an `allow` entry for a path could be used to switch every rule off on another route (`/users/..%2F..%2Fhealth`), and `restrict` and rate limits could be walked around with an encoded slash. `restrict` works without rules or limits next to it. A shared rate-limit store that is down or slow no longer takes the deny list and the rules with it, and Upstash is given up on after 2 seconds. Events mask credentials inside a body logged as one value. An `onError` that throws can no longer end the process. An unknown key in an `allow` entry is named at startup.
