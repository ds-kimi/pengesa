---
"pengesa": minor
---

Add `guardJob(name, handler)` and `untrusted(value)` for second-order injection. `guardJob` runs work that has no request (queues, cron jobs) in a context of its own. `untrusted` marks values read back from storage, or a job's payload, as client input for the current request or job. Every sink then checks them like request values, under the same rules. Unmarked stored values are still not checked: see `docs/limits.md`. Events from a job carry the method `JOB` and the job's name as their path, and the value source `stored`. `doctor` now points at the helpers when sink calls ran outside any request.
