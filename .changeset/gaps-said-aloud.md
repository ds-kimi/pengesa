---
'pengesa': patch
---

More ways to be unprotected are now said:

- At start-up and in `doctor`: the CommonJS files that took a function of `fs`, `child_process` or `vm` before pengesa started (`const { readFileSync } = require('fs')`). What they do with it is not checked, and `doctor` said that the rule blocks.
- In `doctor`: a rate limit, a `restrict` entry or a detector on whose path no request came yet; a page below a `restrict` path that is open to everybody; the scripts, `Dockerfile` or `Procfile` that start the app without `pengesa.mjs`; `PENGESA_MODE` in a `.env` that the running app did not get; how many requests ran out of `timeBudgetMs`.
- In `doctor`: the detectors of the project that were not passed while others run (before, only when none ran).
- `mode: 'block'` said that it turns on cross-site checks, also in Express, Fastify, Hono and Koa: only `guardAction` and `guardRoute` of Next.js have one. The message says so, and `doctor` names `csrf.origin` where it is set and not loaded.
- In `init`: the script `dev` needs the flag as well as `start`.
