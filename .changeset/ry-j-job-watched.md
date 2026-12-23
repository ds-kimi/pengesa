---
"pengesa": patch
---

`pengesa forge map --changed`, `forge check --changed` and `forge report` no longer say that a detector watches a queue worker or a schedule that is not in `guardJob`. A detector on `JOB /mail` was taken for a watch on `new Worker('mail', ...)`, while pengesa asks it only about `guardJob('mail', ...)`. A job in `guardJob` is now matched by the name given there.

In an app that has tools for a model, the first `forge check --changed` after the upgrade asks about them: answer, or take them as they are with `pengesa forge map --lock`.
