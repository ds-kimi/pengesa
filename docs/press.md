# Press kit

Everything needed to write about pengesa, a video or a post, without
digging through the repository. Every number below links to the file that
measures it. If a claim is not here, the project does not make it.

## In one sentence

> pengesa is a security layer that runs inside your web app and stops attacks at the dangerous call, with no account and no external service.

## In three sentences

> pengesa is a security layer that runs inside your web app and stops attacks at the dangerous call, with no account and no external service. It watches the calls an attack needs (SQL and NoSQL queries, shell commands, file paths, outbound requests) and blocks one only when a value from the request changes what the call does. It sets up with one command for Next.js, Express, Fastify and Hono, starts in monitor mode, and is open source under Apache-2.0.

## Slogan

> Stops attacks at the dangerous call.

Five short lines may stand beside it, each for one use. None of them takes its
place.

| Line | Use |
|---|---|
| A wall with a door in it. | Pictures with almost no words |
| Blocks a call only when a value from the request changes what it does. | Banners and talks for developers |
| Starts by watching. Blocks when you say so. | Setting it up |
| Inside your app. No account, no outside service. | Ads and small places |
| Checks for your app alone, kept only when their tests pass. | `pengesa forge` |

## The name

*Pengesa* is Albanian for "the barrier" (the definite form of *pengesë*).
Say it **pen-GEH-sah**, three syllables, stress on the middle one, a hard *g* as in "get". Written in
lower case: pengesa.

The mark is a stepped lozenge from Albanian kilim weaving with an arched
gate through it, a woven pattern that is also a wall with a door.

## Fact sheet

**What it is.** An npm package, `pengesa`, with zero runtime dependencies.
It runs in the application's own process. No account, no hosted service, no
telemetry, no update check: the only outbound calls are the ones the user
configures.

**How it decides.** Three layers ([`design.md`](design.md), D1):

- *Request layer.* Blocks only what is unambiguous: rate limits and deny
  lists in block mode; exploit shapes of known CVEs, scanner probes and
  protocol abuse once each rule is set to `'block'` by name. Generic
  injection patterns are only flagged here.
- *Sink layer* (Node). Hooks the dangerous calls: database drivers (`pg`,
  `postgres`, `mysql2`, `mysql`, `better-sqlite3`, `sqlite3`, `node:sqlite`,
  `@libsql/client`, `@neondatabase/serverless`, `mongodb`),
  `child_process`, `fs`, outbound connections. Once its rule is set to `'block'`,
  it blocks when a value from the current request appears in the call **and changes its structure**:
  closes a quoted string, adds a shell operator, walks out with `../`,
  resolves to a private address.
- *Developer layer.* Small guards for server actions and routes.

**Rules of one app.** `pengesa forge` lists the ways into an app and the
dangerous calls each may reach, and runs the proof of the checks written for
that app alone, by hand or by a coding agent: what each must catch, and what
it must let through. Detectors start in monitor mode, like the rest. The idea
has earlier work behind it, listed in [`research.md`](research.md#earlier-work-on-checks-made-for-one-application).

**Frameworks.** Next.js 15 and 16 (App Router, Node and Edge runtimes),
Express, Fastify, Hono, Koa, and a generic Fetch entry. Node 22, 24 and 26.

**Safe defaults.** Starts in monitor mode: it reports and blocks nothing
until the user switches to block. Fails open: an internal error lets the
request through. `PENGESA_MODE=off` turns it off without a code change.

**Command line.** `pengesa init` (sets it up), `doctor` (what is hooked and
what has seen a real call), `replay` (what recorded traffic would have
triggered), `dashboard` (a local page), `report` (a Markdown summary), `forge` (the
map and the proofs). All of them in [`reference/cli.md`](reference/cli.md).

### Measured

Measured on 2026-12-23, Apple M5, Node 26, except round 5 of the bypass log,
on 2026-12-19. Quote the forge number with both halves and its conditions: two
small apps written for this project, one run each, one model.

| Fact | Number | Source |
|---|---|---|
| SQL check vs the database engines, cases judged by Postgres 17, MySQL 8.4 and SQLite themselves | 954,382 / 911,022 / 737,511 | [`benchmarks.md`](benchmarks.md), "Do the MySQL and SQLite tokenizers agree" |
| Of those, injections the engine saw and the check missed (more than one token) | **0** in all three | same |
| Reports where the application had escaped the value correctly | 0 of 563,964 | same |
| Real applications run in block mode with every sink rule (hackathon-starter, Umami, Payload) | 1,211 requests, **0 blocked**, 0 answers different from pengesa off | [`benchmarks.md`](benchmarks.md), "Does it block legitimate traffic?" |
| Bypass attempts on the finished product (round 5) | 103: 48 caught, 48 got through and were fixed, 7 got through and are documented limits | [`bypass-log.md`](bypass-log.md), round 5 |
| Request layer, GET with a query, a cookie and a referer | 0.025 ms mean, 0.034 ms p99 | [`benchmarks.md`](benchmarks.md), "What does it cost?" |
| Added to a parameterised `better-sqlite3` `prepare` | 0.0008 ms | same |
| Start-up on Node, import and install every hook | 40 ms | same |
| Edge bundle, minified and gzipped | 35.7 to 36.3 kB | same |
| Demo shop, 11 attacks | all exploited with pengesa off, all blocked in block mode, normal traffic 5/5 with 0 events | [`examples/demo`](../examples/demo/README.md), `pnpm demo` |
| Detectors written by coding agents for an app kept aside until the end | **6 of 10** planted attacks stopped, 10 of 10 normal visits served; the built-in rules stop 0 of 10 | [`forge-results.md`](forge-results.md) |
| Such detectors on a part of Umami, normal use | 717 requests, 0 refused | same |

### What it does not do

From [`limits.md`](limits.md), "Out of scope", and
[`design.md`](design.md), D17:

- Broken access control, IDOR and business-logic abuse, without a detector
  written for the app: a well-formed query for someone else's row looks like
  any other query. With detectors, part of it: see the measured line above.
- Volumetric DDoS. The rate limiter runs inside the process it protects.
- Output encoding for stored XSS, security headers and CSP, bot detection
  and CAPTCHA, IP reputation feeds.
- Supply-chain attacks and committed secrets.
- On Edge runtimes only the request layer runs; the sink layer needs Node.
- Code already running in the process can unhook everything. It is not a
  sandbox.
- A value has to be found in the call to be judged. The ways it can be lost
  are listed one by one in `limits.md`.

## Captions, ready to paste

**Short (under 100 characters).**
pengesa: a security layer inside your web app. Stops attacks at the dangerous call.

**Medium (a post).**
pengesa is an open-source security layer that runs inside your Node.js or
Next.js app. It hooks the database, shell, file and network calls, and
blocks one only when a value from the request changes what the call does.
No account, no external service. Monitor mode first, then block.

**Forge (under `forge.gif`).**
The query is parameterised, and Ann still reads Bob's invoice. `npx pengesa
forge map` shows where to look, a few lines say the rule only this app has, and
`forge check` keeps the check only once its cases prove it. With it set to
block, a query that names no owner never runs. The fix stays in the code.

**Long (a description under a video).**
This is a real run of pengesa on a deliberately vulnerable Next.js shop.
With pengesa off, a SQL injection in the search box returns two users'
password hashes. One command, `npx pengesa init`, sets pengesa up in
monitor mode. In block mode the same request gets a 403: pengesa saw the
value from the query string close a quoted string in the SQLite query, and
the query never ran. The local dashboard shows the event with the
parameter, the value and the reason. pengesa works with Next.js, Express,
Fastify and Hono, has zero runtime dependencies and is Apache-2.0.

## Assets

| File | What |
|---|---|
| [`media/demo.gif`](media/demo.gif) | 28 s loop, 800 px: attack works, init, attack blocked, dashboard |
| [`media/demo.mp4`](media/demo.mp4) | The same, 1280x720 |
| [`media/demo-vertical.mp4`](media/demo-vertical.mp4) | The same, 1080x1920, for reels and shorts |
| [`media/forge.gif`](media/forge.gif) | The forge walkthrough, 800 px: the hole, the map, one detector, its proof, the detector at work |
| [`media/forge.mp4`](media/forge.mp4) | The same, 1280x720 |
| [`media/hero.png`](media/hero.png) | One still with the results table |
| [`media/dashboard.png`](media/dashboard.png) | The local dashboard |
| [`../brand/`](../brand/README.md) | Logo in every form and colour, icons, banners and posts for each platform, ads, slides, eight large pictures, wallpapers, print, colours as files, and the guidelines |

Alt text and captions for each image are in
[`media/README.md`](media/README.md).

## Licence

The code is under Apache-2.0. The logo and the media are under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): reuse them with
credit to the pengesa project. Please do not use the logo in a way that
suggests the project endorses you or your product.
