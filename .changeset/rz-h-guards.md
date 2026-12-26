---
"pengesa": patch
---

`guardAction` with a schema that is a function, as arktype makes them: the schema was run in place of the action, so the action, `auth` and the rate limit never ran. In `guardAction` and `guardRoute`, a limit with `count: 'failures'` no longer counts a call refused for coming from another site: a page there could lock its visitors out of a sign-in.
