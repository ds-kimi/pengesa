# Research

State of the field on 2026-12-19. Every claim about another project links to the file it was read from, at the commit that was read. Download counts are npm's `last-week` figures for 2026-12-11 to 2026-12-17 (`https://api.npmjs.org/downloads/point/last-week/<package>`). Star counts are from the GitHub API on 2026-12-19.

## Where server-side JavaScript runs

| Package | Downloads/week | Note |
|---|---|---|
| express | 227.7M | still the largest by far |
| hono | 128.5M | Workers, Bun, Deno, Node |
| next | 96.6M | flagship target |
| react-router | 85.8M | includes Remix v7 framework mode and plain SPA use |
| wrangler | 55.0M | Cloudflare Workers is a real runtime target |
| h3 | 46.1M | under Nuxt/Nitro, mostly transitive |
| @nestjs/core | 26.9M | sits on Express or Fastify |
| fastify | 25.9M | |
| astro | 14.2M | mostly static sites |
| koa | 11.1M | flat |
| @sveltejs/kit | 5.5M | |
| nuxt | 3.9M | |
| elysia | 2.4M | Bun only |
| @remix-run/node | 1.2M | folded into react-router |

Database drivers: pg 117.4M, drizzle-orm 56.1M, postgres 44.7M, mysql2 28.8M, @prisma/client 26.1M, mongodb 22.9M, better-sqlite3 18.4M, mongoose 9.2M.

What developers already install for security, for scale: express-rate-limit 109.7M, helmet 26.4M, @upstash/ratelimit 3.2M, @vercel/firewall 0.6M (rate limiting through Vercel's own firewall, Vercel only).

Reading: Express, Hono, Next and Fastify cover most server-side JS. `pg` alone is larger than every other driver, which is why the first vertical slice is Next + `pg`.

## Projects in the same space

| Project | Licence | Stars | Downloads/week | Decisions local? | Sink-level? | Next.js story |
|---|---|---|---|---|---|---|
| Aikido Zen (`@aikidosec/firewall`) | AGPL-3.0-or-later or commercial | 261 | 152.9k | detection yes; rate limits and block lists come from the cloud | yes | preload only, standalone output only |
| Arcjet (`@arcjet/next`, `arcjet`) | Apache-2.0 (SDK) | 705 | 100.3k / 117.0k | no: Shield and rate limits are decided by the hosted API | no | wrapper per route |
| ironwall | MIT | 0 | not yet counted | yes | yes | custom server only |
| Patchborn (`@patchborn/node`) | MIT | 0 | 274 | yes without a token | yes | preload; context from the HTTP server patch |
| coraza-node (`@coraza/core`) | Apache-2.0 | 3 | 381 | yes | no | middleware adapter |
| nextjs-fortress | MIT | 58 | not on npm | yes | no | middleware and wrappers |
| Datadog App and API Protection (`dd-trace`) | Apache-2.0 or BSD-3-Clause | n/a | 17.4M (the whole tracer) | needs the Datadog agent and account | yes | preload |
| easy-waf | MIT | 46 | 266 | yes | no | archived 2025-08 |

Small request-pattern middlewares found by search and not read in depth: `@inverz/shield` (MIT, 114/week), `@sharkvoid/rasp` (MIT, 71/week), `firewtwall` (MIT, 96/week), `node-waf` (MIT, 0 stars), `@expresswaf/expresswaf` (10/week), `@stacksjs/waf` (Bun FFI to a Zig CRS engine, tied to the Stacks framework). None has traction, tests against a real engine, or a Next.js App Router story.

Mature projects that are proxies or infrastructure and so not competitors for "lives inside the app": SafeLine, open-appsec, CrowdSec, Coraza itself, BunkerWeb.

### Aikido Zen

Read at [`AikidoSec/firewall-node@bf52536`](https://github.com/AikidoSec/firewall-node/tree/bf52536) and [`AikidoSec/zen-internals@d041468`](https://github.com/AikidoSec/zen-internals/tree/d041468).

- **Licence.** The [LICENSE](https://github.com/AikidoSec/firewall-node/blob/bf52536/LICENSE) opens with: a commercial licence is "mandatory as soon as you develop commercial activities involving Zen by Aikido software without disclosing the source code of your own applications", and names "offering paid services to customers in a web application" as an example. `package.json` declares `AGPL-3.0-or-later`. `zen-internals` carries the same terms ([Cargo.toml](https://github.com/AikidoSec/zen-internals/blob/d041468/Cargo.toml)).
- **How it detects SQL injection.** The JS side lowercases the query and the input, returns early when the input is absent, alphanumeric or a list of numbers ([shouldReturnEarly.ts](https://github.com/AikidoSec/firewall-node/blob/bf52536/library/vulnerabilities/sql-injection/shouldReturnEarly.ts)), then calls WASM ([detectSQLInjection.ts](https://github.com/AikidoSec/firewall-node/blob/bf52536/library/vulnerabilities/sql-injection/detectSQLInjection.ts)). The Rust side tokenizes the query with the `sqlparser` crate's tokenizer (not its parser), replaces the user input with a run of `a` of the same length, tokenizes again and reports an injection when the token count differs or the comment structure changed ([detect_sql_injection.rs](https://github.com/AikidoSec/zen-internals/blob/d041468/src/sql_injection/detect_sql_injection.rs), [tokenize_query.rs](https://github.com/AikidoSec/zen-internals/blob/d041468/src/sql_injection/tokenize_query.rs)).
- **When it cannot tokenize.** The query is allowed by default. Blocking it is opt-in through `AIKIDO_BLOCK_INVALID_SQL` ([docs/invalid-sql-queries.md](https://github.com/AikidoSec/firewall-node/blob/bf52536/docs/invalid-sql-queries.md)), and the doc explains why it matters: "ClickHouse ignores invalid SQL after `;`, and SQLite runs queries before an unclosed `/*` comment".
- **Test payloads.** The payload files come from `payloadbox/sql-injection-payload-list` ([payloads/README.md](https://github.com/AikidoSec/firewall-node/blob/bf52536/library/vulnerabilities/sql-injection/payloads/README.md)). No test runs the cases through a database engine to check the verdict.
- **How it instruments.** `node -r @aikidosec/firewall/instrument`, which needs `module.registerHooks` and refuses to run in worker threads ([instrument/index.ts](https://github.com/AikidoSec/firewall-node/blob/bf52536/library/instrument/index.ts)). Known gap: ESM sub-dependencies of an ESM package are not instrumented ([docs/esm.md](https://github.com/AikidoSec/firewall-node/blob/bf52536/docs/esm.md)). With a bundler, every protected package has to be external ([docs/bundler.md](https://github.com/AikidoSec/firewall-node/blob/bf52536/docs/bundler.md)).
- **SSRF.** It wraps the `lookup` option of `http`/`https` requests and patches undici and `fetch`, so the check sees the resolved address ([HTTPRequest.ts](https://github.com/AikidoSec/firewall-node/blob/bf52536/library/sinks/HTTPRequest.ts), [docs/ssrf.md](https://github.com/AikidoSec/firewall-node/blob/bf52536/docs/ssrf.md)).
- **Next.js.** "At this moment, Zen only supports the standalone output", started with `node -r`. "Including `@aikidosec/firewall` in `middleware.js` or `instrumentation.js` will not work". Attack detection only for packages in `serverExternalPackages`: "`pg` is supported, but `mysql` is not". `setUser` is unsupported ([docs/next.md](https://github.com/AikidoSec/firewall-node/blob/bf52536/docs/next.md)). Nothing for Vercel or Edge.
- **Without the dashboard.** The firewall starts when any of `AIKIDO_BLOCK`, `AIKIDO_TOKEN` or `AIKIDO_DEBUG` is set ([shouldEnableFirewall.ts](https://github.com/AikidoSec/firewall-node/blob/bf52536/library/helpers/shouldEnableFirewall.ts)), so sink detection and blocking work offline. Rate-limit rules, blocked IP and bot lists and per-endpoint settings are pushed from the Aikido service ([Agent.ts](https://github.com/AikidoSec/firewall-node/blob/bf52536/library/agent/Agent.ts), [ServiceConfig.ts](https://github.com/AikidoSec/firewall-node/blob/bf52536/library/agent/ServiceConfig.ts)); there is no local way to set them. There is no local event sink beyond the process log.
- **Body cap.** Requests over 20 MB get a 413 by default ([docs/body-size.md](https://github.com/AikidoSec/firewall-node/blob/bf52536/docs/body-size.md)).

Zen is the technical reference. Its limits for our audience are the licence, the Next.js install, and the cloud for anything beyond injection blocking.

### Arcjet

Read at [`arcjet/arcjet-js@8b21595`](https://github.com/arcjet/arcjet-js/tree/8b21595). The SDK is Apache-2.0 ([LICENSE](https://github.com/arcjet/arcjet-js/blob/8b21595/LICENSE)).

- **A key and a login come first.** Setup starts with `npx @arcjet/cli auth login` and `ARCJET_KEY` ([arcjet-next/README.md](https://github.com/arcjet/arcjet-js/blob/8b21595/arcjet-next/README.md)).
- **What runs in the process.** Bot detection from the user agent, email syntax checks, sensitive-information detection and local filters, in WASM ([arcjet/src/index.ts](https://github.com/arcjet/arcjet-js/blob/8b21595/arcjet/src/index.ts), [analyze-wasm](https://github.com/arcjet/arcjet-js/tree/8b21595/analyze-wasm)).
- **What does not.** The local half of `shield()` and of every rate-limit rule only looks up a cached earlier denial and otherwise returns `NOT_RUN`; the verdict comes from `client.decide()`, a call to Arcjet's API. In the source's words, "Decide's result is authoritative for these rules". When the API cannot be reached the SDK returns an error decision, which fails open ([arcjet/src/index.ts](https://github.com/arcjet/arcjet-js/blob/8b21595/arcjet/src/index.ts), around `shield`, `tokenBucket` and the `remote` section of `protect`).
- **No sinks.** Arcjet judges requests. It does not see the query, the command or the outbound call.
- **Direction.** The README now leads with AI features: prompt injection, agent tool calls.

Arcjet has the developer experience. It is not usable offline or without an account.

### ironwall

Read at [`D24-Fintech-Group/ironwall@1e1d519`](https://github.com/D24-Fintech-Group/ironwall/tree/1e1d519). MIT, zero dependencies, CommonJS, about 40,000 lines of JavaScript, repository created 2026-12-18 and v1.3.0 published the same day.

- **Shape.** A request firewall that blocks by default ("strict, blocking" in the [README](https://github.com/D24-Fintech-Group/ironwall/blob/1e1d519/README.md)), attached to the Node HTTP server with `wall.attach(server)`, plus runtime guards for SQL, MongoDB, shell, file and outbound calls, plus modules for sign-in protection, GraphQL limits, bot scoring, LLM prompt checks and TLS.
- **SQL guard.** A hand-written tokenizer with per-dialect flags. Same test as Zen: replace the value with neutral filler of equal length, tokenize both, compare boundaries ([lib/rasp/sql.js](https://github.com/D24-Fintech-Group/ironwall/blob/1e1d519/lib/rasp/sql.js)).
- **Database hooks.** `wall.protectDb(pool)` wraps an instance; `wall.protectDb()` looks for installed drivers and patches prototypes (README, "Runtime guards").
- **Next.js.** Custom server only. "Without a custom server there is no Node server object to attach to ... the app-router case is not covered" (README, "Next.js").
- **Its own account of its evidence** ([docs/LIMITATIONS.md](https://github.com/D24-Fintech-Group/ironwall/blob/1e1d519/docs/LIMITATIONS.md)): Express, Fastify and Koa adapters "were tested against stand-ins"; tested on one Node version and one OS; "Every attack and every legitimate request in the tests ... was written by the author of the rules. No third-party corpus, no recorded production traffic"; "Nothing here has run in production". Its request filter refuses 0.6 to 3.3% of legitimate requests chosen to look suspicious.
- **Worth borrowing.** The honesty of that limits file, and the list of framework-internal headers that must never be accepted from outside ([lib/protocol.js](https://github.com/D24-Fintech-Group/ironwall/blob/1e1d519/lib/protocol.js)).

### Patchborn

Read at [`Ri4dH/Patchborn@c23fd35`](https://github.com/Ri4dH/Patchborn/tree/c23fd35). MIT, created 2026-12-08, labelled "Experimental, not production-hardened" in its [README](https://github.com/Ri4dH/Patchborn/blob/c23fd35/README.md).

- **Shape.** A sink-level SDK (`@patchborn/node`) plus a self-hosted platform (API, worker, dashboard, Postgres) whose point is an agent that proposes a fix as a pull request. The SDK is a small part of the project.
- **SDK.** Hand-written lexers for Postgres, MySQL and POSIX shell ([src/lexers](https://github.com/Ri4dH/Patchborn/tree/c23fd35/packages/sdk-node/src/lexers)); sinks for `pg`, `mysql2`, `better-sqlite3`, `mongodb`, `child_process`, `fs` and outbound HTTP ([src/sinks](https://github.com/Ri4dH/Patchborn/tree/c23fd35/packages/sdk-node/src/sinks)). Two runtime dependencies: `import-in-the-middle` and `require-in-the-middle` ([package.json](https://github.com/Ri4dH/Patchborn/blob/c23fd35/packages/sdk-node/package.json)). Loaded with `node --import` or `-r`.
- **Local mode.** "Without a token the SDK runs locally: nothing leaves the process" ([sdk README](https://github.com/Ri4dH/Patchborn/blob/c23fd35/packages/sdk-node/README.md)).
- **Next.js.** Context comes from its HTTP server patch; `mysql2` "must be in `serverExternalPackages`" ([docs/04-sdk-node.md](https://github.com/Ri4dH/Patchborn/blob/c23fd35/docs/04-sdk-node.md)). No wrapper path for a bundled driver and no report that a hook never fired.
- **Evidence.** Integration tests run against real Postgres through testcontainers, which is more than the others do. The attack and benign corpora are produced by the project's own scripts ([scripts/corpora](https://github.com/Ri4dH/Patchborn/tree/c23fd35/scripts/corpora)).
- **No request layer.** No rate limiting, no CVE rules, no scanner handling.

### coraza-node

Read at [`coraza-incubator/coraza-node@8544fa1`](https://github.com/coraza-incubator/coraza-node/tree/8544fa1). Apache-2.0 ([LICENSE](https://github.com/coraza-incubator/coraza-node/blob/8544fa1/LICENSE)). The OWASP Coraza engine compiled to WASM with the Core Rule Set baked in; adapters for Express, Fastify, Next and Nest. "Experimental ... an independent community project", preview releases only, last push 2026-07-20 ([README](https://github.com/coraza-incubator/coraza-node/blob/8544fa1/README.md)).

Request-side only, with the Core Rule Set's false-positive profile. Its own numbers are p99 around 37 ms under full CRS with a pool of worker threads. The Next adapter is a middleware that has to read the body and can skip it ([packages/next/src/index.ts](https://github.com/coraza-incubator/coraza-node/blob/8544fa1/packages/next/src/index.ts)). A different trade: the most widely reviewed rule set there is, at a cost in latency and tuning that the target user here will not pay.

### nextjs-fortress

Read at [`mindfiredigital/nextjs-fortress@680200a`](https://github.com/mindfiredigital/nextjs-fortress/tree/680200a). MIT, 58 stars, last push 2026-02-06, not published to npm under that name. Middleware validators (deserialization shapes for CVE-2025-55182, injection patterns, encoding, CSRF), a rate limiter, security headers, and wrappers for API routes and server actions ([src](https://github.com/mindfiredigital/nextjs-fortress/tree/680200a/packages/nextjs-fortress/src)). It buffers the whole request body with `request.clone().arrayBuffer()` in middleware ([requestValidator.ts](https://github.com/mindfiredigital/nextjs-fortress/blob/680200a/packages/nextjs-fortress/src/middleware/requestValidator.ts)). Request patterns only, no sinks, and it lives in the middleware that the bypass class below skips.

## Is the gap real?

Yes, with a caveat.

Nothing found combines a permissive licence, fully local decisions, sink-level blocking and an install that works on the Next.js App Router without changing the start command. Zen has the technique, not the licence or the install. Arcjet has the install, not the independence, and no sinks. coraza-node has the pedigree, not the precision or the speed.

The caveat is that the category is filling with new zero-dependency projects. ironwall and Patchborn both appeared in December 2026, both are MIT, both block at the sink with a hand-written tokenizer, and nobody has reason to trust either yet. One more of those is not a contribution.

What pengesa has to do better, stated plainly:

1. **Evidence the author did not write.** Zen tests against a public payload list but never asks a database whether the verdict is right. ironwall says in its own docs that every test case was written by the rule author. Patchborn generates its corpora. Pengesa's SQL detectors are held to a differential test against real Postgres, MySQL and SQLite, to external payload sets, to false-positive runs on real apps, and to a public bypass log (D18).
2. **Next.js without a custom server or a preload flag.** Zen requires standalone output and `node -r`. ironwall requires a custom server. Pengesa installs from `instrumentation.ts`, which the spike showed works for externalised packages on Next 16, and offers `guard()` where it does not.
3. **Hooks that report whether they have fired.** Every project above reports a patched driver as protected. With a bundled driver that is false, and none of them can tell. Pengesa reports "installed, not yet seen" until a real call passes through (D2).
4. **Monitor by default, block only on what is certain.** ironwall blocks request patterns by default and measures 0.6 to 3.3% false refusals on suspicious-looking legitimate input. Pengesa blocks at the request layer only on unambiguous shapes and leaves injection verdicts to the sink (D1, D5).
5. **Unparseable SQL with user input in it is not silently allowed.** Zen allows it unless a flag is set.
6. **Rate limits and visibility with no account.** In Zen these come from the cloud; in Arcjet everything does.

What the others do that pengesa does not in v1: Arcjet's bot reputation and email checks, ironwall's breadth of modules, Patchborn's fix pull requests. These are listed in [`roadmap.md`](roadmap.md), with the reason each is out.

**Parity, 2026-12-20.** Features the others ship that pengesa now answers, all local and opt-in:

| Feature elsewhere | pengesa |
|---|---|
| 429 and `RateLimit` headers (express-rate-limit, Arcjet) | `ratelimit` answers 429 with `Retry-After`, `RateLimit-Policy`, `RateLimit` |
| Rate limit by user, `setUser`, blocked users (Zen) | `rateLimits[].key`, `setUser`, `deny.users` (`user.deny`) |
| `skipSuccessfulRequests` (express-rate-limit) | `rateLimits[].count: 'failures'` |
| Per-route IP allow lists (Zen) | `restrict` (`ip.restrict`) |
| Bot blocking by user agent (Zen, Arcjet) | `deny.userAgents` with named crawler groups (`ua.deny`), no reputation |
| Attack-wave detection (Zen) | `wave.scan`, per instance |
| Outbound domain blocking (Zen) | `outbound.allow` (`outbound.deny`) |
| Code injection / `eval` (Zen, ironwall) | `code.sink`, `code.request` |
| IDOR protection (Zen) | `tenant`, `setTenant`, `withoutTenant` (`tenant.sink`) |
| API discovery (Zen) | routes inventory, `pengesa routes`, dashboard panel |
| OpenTelemetry export (Datadog AAP) | `otlpSink` |
| Koa, `mysql`, `sqlite3`, libsql, Neon (Zen) | `pengesa/koa` and the four drivers |

## Earlier work on checks made for one application

Searched on 2026-12-22: papers, GitHub, npm and the open web, for tools that derive checks from an application's own code and enforce them while it runs. The parts of `pengesa forge` are not new. The papers below were read as abstracts, the projects as their README at the commit given.

| Work | What it does | What pengesa shares with it, and what differs |
|---|---|---|
| [AMNESIA](https://doi.org/10.1145/1101908.1101935) (Halfond and Orso, ASE 2005) | Analyses a web application's code to build a model of the queries it can legitimately make, then checks each query against that model at run time, before the database sees it | The idea behind `onlyQueries`: a query whose shape the code does not hold is refused. AMNESIA builds the model by program analysis. In pengesa a person or an agent lists the queries, and a test proves the list |
| [Blockaid](https://www.usenix.org/conference/osdi22/presentation/zhang) (Zhang and others, OSDI 2022) | A proxy that intercepts an application's SQL queries and their results, verifies each query against a data-access policy with SMT solvers, and blocks those that do not comply | The idea behind `ownedBy` and `tenant`: access rules enforced at the query. Blockaid proves compliance with a written policy. `ownedBy` only looks for the owner in the filter, which is weaker, and needs no solver or proxy |
| [Ote](https://arxiv.org/abs/2411.11380) (Zhang and others, 2024) | Extracts the access-control policy hidden in a Ruby on Rails application by exploring its execution paths, for a person to check and then enforce | The same first step as `forge map`: get the rules out of the code, then have a person confirm them. The map lists ways in and calls, and extracts no policy |
| [MINES](https://arxiv.org/abs/2512.06906) (Zhang and others, ICSE 2026) | A language model proposes invariants between a web API and its database tables, normal logs reject the wrong ones, and the rest become Python code that verifies the logs | The closest in method: a model proposes, evidence decides, plain code runs. MINES finds anomalies in logs. A detector runs in the application, before the call |
| [semgrep-rule-compiler](https://github.com/compiled-ai-labs/semgrep-rule-compiler/tree/832fd38ae6ebbc31f8d9cb79396555f9c7d1d428) (Apache-2.0) | A model turns a written standard into a Semgrep rule, kept only if it flags the bad example and passes the good one | The same gate as `forge check`, for static analysis |
| [semgrep-rule-creator](https://github.com/trailofbits/skills/tree/c8b882174a4a67ef0ff56ea9eb1f02fd62e764e5/plugins/semgrep-rule-creator) (Trail of Bits) | A skill for coding agents that writes Semgrep rules together with their tests | The same way to ship it, a skill, for static analysis |

Aikido Zen also has an opt-in protection against IDOR, compared with `tenant` in the table above.

What was not found: an open-source tool for Node in which checks written for one application, by hand or by an agent, have to pass a proof and then run inside that application at the query, the command, the file or the connection. That is what one day of searching shows. It is not a claim to be the first, and the project does not make one.

## External payload sets and their licences

Used as test input (D18). Checked 2026-12-19.

| Set | Licence | Use |
|---|---|---|
| [libinjection](https://github.com/libinjection/libinjection) test corpus | BSD-3-Clause ([COPYING](https://github.com/libinjection/libinjection/blob/main/COPYING)) | may be redistributed with its notice |
| [PayloadsAllTheThings](https://github.com/swisskyrepo/PayloadsAllTheThings) | MIT | may be redistributed with its notice |
| [SecLists](https://github.com/danielmiessler/SecLists) | MIT | may be redistributed with its notice |
| [OWASP Core Rule Set](https://github.com/coreruleset/coreruleset) regression tests | Apache-2.0 | may be redistributed with its notice |
| [sqlmap](https://github.com/sqlmapproject/sqlmap) tamper output | GPL-2.0-or-later with exceptions | generated at test time by running sqlmap; neither sqlmap nor its output is committed |
| `payloadbox/sql-injection-payload-list` | repository no longer reachable | not used; Zen ships a copy, which is AGPL-encumbered as distributed |

No payload set becomes a runtime dependency or part of the published package.

## The name

`pengesa` re-checked on 2026-12-19, unauthenticated: `npm view pengesa` returns 404, the registry search for scope `pengesa` returns no packages, the GitHub API returns 404 for the user or organisation `pengesa`, and `pengesa.dev` has no DNS records. This is not a trademark search, and none of it is reserved until the owner registers it.
