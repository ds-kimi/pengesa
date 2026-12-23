<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/lockup-on-dark.svg">
    <img src="brand/lockup-on-light.svg" alt="pengesa" width="320">
  </picture>
</p>

<p align="center"><strong>Stops attacks at the dangerous call.</strong></p>

pengesa is a security layer that runs inside your web app. You don't need an account, and it talks to no outside service. It watches the calls an attack needs (SQL and NoSQL queries, shell commands, file paths, outbound requests) and blocks one only when a value from the request changes what the call does. For Next.js, Express, Fastify, Hono and Koa, in monitor mode until you say otherwise, open source under Apache-2.0.

Built-in rules stop injection. They cannot know that an invoice belongs to one person, or that a price must not come from the client. So pengesa also helps you, or your coding agent, write the checks only your app needs, and keeps only the ones that a test proves.

![A terminal, six steps on a small invoice app. Ann asks for invoice 2 and gets one that belongs to Bob. npx pengesa forge map lists the route GET /api/invoices/:id with no check of the caller in sight. A detector of nine lines says that an invoice belongs to its owner_id. npx pengesa forge check answers proved. With the detector set to block, the same request gets a 403. With the owner added to the query, Ann gets her own invoice, and null for the one of Bob.](docs/media/forge.gif)

*The app of [the forge guide](docs/guides/forge.md#follow-it-once). A real run, rebuilt by `pnpm media`.*

## The rules only your app has

Ask where to look. This reads your code, runs nothing, sends nothing, and works before pengesa is installed:

```sh
npx pengesa forge map
```

```text
invoices · Express · 1 file read

  1 way into this app: 1 route
  1 may reach a database, a file, a command or another server

  Look here first: 1 way in with no check of the caller in sight

    GET /api/invoices/:id                         server.js:15
        db.prepare  server.js:16
```

The query there is parameterised, so there is no injection. Anybody can still read any invoice. You know the rule, so write it down:

```js
// pengesa/detectors/invoice-owner.js
import { ownedBy } from 'pengesa';

export default ownedBy({
  id: 'app.invoice-owner',
  routes: ['GET /api/invoices/:id'],
  table: 'invoices',
  column: 'owner_id',
  why: 'An invoice is read by somebody it was not sent to',
});
```

Next to it go its cases: attacks it must catch, and normal use it must let through. A detector without a proof is not kept:

```text
$ npx pengesa forge check
  proved     app.invoice-owner  pengesa/detectors/invoice-owner.js
             2 attacks caught, 2 that nothing else refuses; 5 normal cases let through
```

Set to `block`, it refuses the query that names no owner, before it runs. The fix is still in your code: add the owner to the query. The detector then watches that it stays there, and `forge check --changed` asks in CI about each new route.

[Follow it once](docs/guides/forge.md#follow-it-once), about ten minutes · [ten recipes with their cases](docs/guides/recipes.md) · [let your coding agent do it](docs/guides/skills.md) with `npx pengesa skills`

### What it stopped, and what it missed

Coding agents used the skill on test apps with holes planted in them. The clinic was kept aside and run once, at the end ([`docs/forge-results.md`](docs/forge-results.md)):

| | Shop, used to improve the skill | **Clinic, never seen before** |
|---|---|---|
| Planted attacks stopped by the built-in rules | <!-- sync:shop.builtin -->0<!-- /sync --> of <!-- sync:shop.holes -->12<!-- /sync --> | <!-- sync:clinic.builtin -->0<!-- /sync --> of <!-- sync:clinic.holes -->10<!-- /sync --> |
| Planted attacks stopped with the forged detectors | <!-- sync:shop.stopped -->10<!-- /sync --> of <!-- sync:shop.holes -->12<!-- /sync --> | **<!-- sync:clinic.stopped -->6<!-- /sync --> of <!-- sync:clinic.holes -->10<!-- /sync -->** |
| Holes named in the agents' report | <!-- sync:shop.named -->12<!-- /sync --> of <!-- sync:shop.holes -->12<!-- /sync --> | <!-- sync:clinic.named -->10<!-- /sync --> of <!-- sync:clinic.holes -->10<!-- /sync --> |
| Normal visits served | <!-- sync:shop.visits -->14<!-- /sync --> of <!-- sync:shop.visits -->14<!-- /sync --> | **<!-- sync:clinic.visits -->10<!-- /sync --> of <!-- sync:clinic.visits -->10<!-- /sync -->** |

What got through: opening *one* record of somebody else when the query does not name the owner (three times), a refund larger than its order, and two attacks that were reported but not blocked. On a real app, Umami, the detectors written for a part of it refused none of <!-- sync:umami.requests -->717<!-- /sync --> normal requests. Both test apps are small and were written for this project, and each figure is one run with one model.

## Quick start

In a Next.js app (15 or 16), on Node 22 or later:

```sh
npm install pengesa
npx pengesa init
npm run dev
```

`init` writes one file, `instrumentation.ts`:

```ts
import { register as pengesa } from 'pengesa/next';

export function register() {
  pengesa({ mode: 'monitor' });
}
```

The server prints one line saying what is hooked:

```
[pengesa] mode monitor · http.dispatch: installed, not yet seen · child_process: installed, not yet seen · net.connect: installed, not yet seen · fs: installed, not yet seen · ...
```

Use the app, then ask which hooks have seen a real call:

```sh
npx pengesa doctor
```

Monitor mode blocks nothing, unless a rule is set to `'block'` in `rules`: a per-rule setting wins over the mode, and only `PENGESA_MODE` overrides both. Each attack it sees is one JSON line on stdout:

```json
{"pengesa":{"schema":1,"type":"flag","mode":"monitor","request":{"method":"GET","path":"/api/file"},"findings":[{"ruleId":"path.sink","level":"preview","action":"flag","wouldBlock":false,"reason":"path traversal: path is where the \"..\" segments of a value lead (fs)","source":"query","key":"name","value":"../.secret"}]}}
```

When the reports look right, turn blocking on for the rules you have watched. Detection rules are new and ship as `preview`, so `mode: 'block'` alone blocks only rate limits, deny lists and cross-site actions; each preview rule is switched on by name:

```ts
pengesa({ mode: 'block', rules: { 'sqli.sink': 'block', 'path.sink': 'block' } });
```

A bad block is undone without a deploy: set `PENGESA_MODE=off` (or `monitor`) and restart. The environment variable wins over per-rule settings; the `mode` option does not.

`init` also knows Express, Fastify, Hono, Koa and plain Node servers: there it writes `pengesa.mjs`, loaded with `node --import ./pengesa.mjs`. That file turns on the sink layer and the limits and lists you configure; the request rules (scanner probes, CVE shapes) need the adapter of your framework as well. The [guides](docs/guides/README.md) cover each framework, and [going from monitor to block](docs/guides/monitor-to-block.md) step by step.

![A terminal sends a SQL injection to a demo shop with pengesa off, and the shop answers with two users' password hashes. npx pengesa init sets pengesa up. The same request in block mode gets a 403, and the shop log says pengesa blocked it at the SQLite query. The local dashboard lists the blocked events and opens the one for the search, showing the rule, the reason and the value. An end card shows four attacks exploited with pengesa off and safe in block mode, with normal traffic going through in both.](docs/media/demo.gif)

*The same SQL injection against a Next.js demo shop, without pengesa and in block mode. The query never runs, and the event names the parameter, the value and the reason. A real run, rebuilt by `pnpm media`.*

## How it decides

Three layers, and each one blocks only what it can be sure of ([`docs/design.md`](docs/design.md), D1).

- The request layer runs on every request, on Node and on Edge. On a Node server it reads the address and the headers, not the body, which the sink layer covers ([why](docs/limits.md#rules-for-known-vulnerabilities-protocol-abuse-and-probes)). It can block what is unambiguous: rate limits and deny lists in `mode: 'block'`, and exploit shapes of known CVEs, scanner probes and protocol abuse once you set each rule to `'block'` by name. A request that only *looks* like an injection is flagged, and not blocked here unless you set that rule to `'block'` yourself, which we advise against: `O'Brien` and a SQL tutorial are not attacks.
- The sink layer (Node only) hooks the calls an attack needs: database drivers, `child_process`, `fs`, outbound connections. Once its rule is set to `'block'`, it blocks when a value from the current request is in the call and changes its structure: it closes a quoted string, adds a shell operator, walks out of a folder with `../`, makes the server connect to a private address. A parameterised query, or a value the app escaped, passes whatever it contains.
- The developer layer is `guardAction` and `guardRoute`, for Next.js server actions and route handlers. They add an origin check, a rate limit, an `auth` callback and input validation with any Standard Schema (zod, valibot, arktype). `guard(db)` protects a database client the automatic hooks cannot reach. `guardJob` and `untrusted` cover work with no request, such as queues and cron jobs, and values that come back from storage.

When pengesa blocks at a sink, the dangerous call doesn't happen. The query is never sent, or the command never runs, and the request gets a 403.

pengesa reports a hook as active only after a real call has gone through it. When one never does, it's usually because a bundler inlined the database driver. `doctor` tells you, and `guard(db)` fixes it.

## What is in it

All of it runs in your process. What needs a setting is off until you write it.

<!-- sync:features -->

- **[Injection checks at the call](docs/guides/monitor-to-block.md)** *(`@prisma/client` in the next release)*: SQL and NoSQL queries, shell commands, file paths and outbound connections are compared with the values of the request, thousands of them in a large body too, and stopped when one changed their structure.
- **[Code injection](docs/rules/code.sink.md)**: What `Function` and `vm` compile is checked, and `eval` too when you opt in with `hooks: { eval: true }`.
- **[Stored values and jobs](docs/guides/monitor-to-block.md#1-check-the-hooks-fired)**: `untrusted` marks a value that comes back from storage, and `guardJob` covers work with no request, such as queues and cron jobs.
- **[MCP servers and AI tools](docs/guides/tools.md)** *(in the next release)*: `guardTool` checks what a model sends to a tool at every command, query, file and connection the tool reaches, and `forge map` lists your tools.
- **[Request rules](docs/reference/rules.md)**: Scanner probes, protocol abuse and values that look like an attack are reported before your code runs.
- **[Known vulnerabilities](docs/cve/README.md)**: Requests with the shape of a known Next.js or React exploit are reported, until you update.
- **[Monitor, then block](docs/guides/configuration.md)**: Nothing blocks until you say so, one rule at a time, and `PENGESA_MODE` turns it all off without a deploy.
- **[Rate limits](docs/guides/configuration.md#rate-limit-answer)**: Counted by address, by user or by your own function, for every request or only the failed ones, each call of a tRPC batch included, and answered with 429 and `Retry-After`.
- **[Shared counters](docs/guides/rate-limit-stores.md)**: Rate limits count in memory, or in Redis, Upstash or Workers KV when you run several instances.
- **[Lists you write](docs/rules/lists.md)**: Refuse addresses, users (`setUser`) and user agents, crawlers by group included, or keep a path, a tRPC procedure in a batch included, for the addresses you name.
- **[Outbound allow list](docs/guides/configuration.md#outbound-allow-list)**: With `outbound.allow`, a connection to a host that is not listed is reported or refused.
- **[Programs allow list](docs/guides/configuration.md#programs-the-app-may-start)** *(in the next release)*: With `commands.allow`, a program that is not listed is reported or refused when a request makes the app start it.
- **[Tenant isolation](docs/guides/configuration.md#tenant-isolation)**: Once `setTenant` names the tenant, a SQL query on its tables that does not filter on it is reported.
- **[Attack waves](docs/guides/events-and-dashboard.md#attack-waves)**: Many probes from one address become one event, and `waves.block` refuses that address for a while.
- **[Guards for Next.js](docs/guides/next.md#server-actions-and-route-handlers)**: `guardAction` and `guardRoute` add an origin check, a rate limit, your `auth` callback and a schema to one server action or route.
- **[Forge](docs/guides/forge.md)** *(in the next release)*: Lists the ways into your app and the dangerous calls they may reach, proves the detectors you wrote, and asks about new routes in CI.
- **[Detectors of your own](docs/guides/detectors.md)** *(in the next release)*: Ready-made ones for who owns a record, fields a client never sends, ids tried in turn and more, or one you write.
- **[Skills for coding agents](docs/guides/skills.md)** *(in the next release)*: Your coding agent sets pengesa up, writes detectors and reads the events, with instructions copied into your project.
- **[Setup and health](docs/guides/troubleshooting.md)**: `init` writes the entry file, and `doctor` says which hooks saw a real call and what protects nothing.
- **[Replay](docs/guides/monitor-to-block.md#4-replay-before-you-switch)**: Shows what recorded requests would have triggered, before you turn blocking on.
- **[Events where you want them](docs/guides/events-and-dashboard.md#where-events-go)**: Standard output, a file, a webhook, Slack, Discord, any OpenTelemetry collector, or a sink of your own.
- **[The line to fix](docs/guides/events-and-dashboard.md#the-line-that-made-the-call)** *(in the next release)*: An event names the line of your code that made the dangerous call, in a Next.js production build too, and none when it is not sure. The dashboard and the report list the lines to fix.
- **[Dashboard and report](docs/guides/events-and-dashboard.md#dashboard)**: A page on your machine shows events live, and `report` sums up a period in Markdown.
- **[Routes inventory](docs/guides/events-and-dashboard.md#routes)**: Which routes the app served and which dangerous calls they reach, with the names of parameters and never their values.
- **[AI tooling](docs/guides/ai.md)**: A model of your choice explains and sorts events after secrets are taken out. Optional, and never in the path of a request.

<!-- /sync -->

The commands, each with its options in the [reference](docs/reference/cli.md):

<!-- sync:commands -->

| `npx pengesa` | |
|---|---|
| [`init`](docs/reference/cli.md#init) | Set pengesa up in this app, in monitor mode |
| [`doctor`](docs/reference/cli.md#doctor) | Check versions, hooks and settings of this app |
| [`replay`](docs/reference/cli.md#replay) | Replay recorded requests and show what would be blocked |
| [`dashboard`](docs/reference/cli.md#dashboard) | Watch events live on a local page |
| [`routes`](docs/reference/cli.md#routes) | List the routes the app served and the sinks they reach |
| [`forge`](docs/reference/cli.md#forge-map) | Map the ways into this app, and prove the detectors written for it *(in the next release)* |
| [`skills`](docs/reference/cli.md#skills) | Copy the skills for coding agents into this project *(in the next release)* |
| [`report`](docs/reference/cli.md#report) | Write a Markdown summary of a period |
| [`ai`](docs/reference/cli.md#ai) | Optional model help: explain, triage, suggest, report |

<!-- /sync -->

## What works where

<!-- sync:frameworks -->

| Framework | Runtime | Request layer | Sink layer | Developer layer | Entry |
|---|---|---|---|---|---|
| [Next.js](docs/guides/next.md) 15 and 16 | Node (`next start`, standalone, self-hosted) | yes | yes | yes | `pengesa/next` in `instrumentation.ts` |
| [Next.js](docs/guides/next.md) 15 and 16 | Vercel functions (Node), **unverified** | yes, through `proxy.ts` / `middleware.ts` | `guardRoute`, `guardAction`, `guard(db)` | yes | `npx pengesa init --edge` |
| [Next.js](docs/guides/next.md) 15 and 16 | Edge runtime | yes | no | no | `withPengesa` in `proxy.ts` / `middleware.ts` |
| [Express](docs/guides/express.md) 4 and 5 | Node | yes, with the adapter | yes | `guard(db)` | `pengesa/express` |
| [NestJS](docs/guides/express.md) | Node, on Express | yes | yes | `guard(db)` | recipe in [`examples/nest`](examples/nest) |
| [Fastify](docs/guides/fastify.md) 4 and 5 | Node | yes, with the adapter | yes | `guard(db)` | `pengesa/fastify` |
| [Hono](docs/guides/hono.md) 4 and 5 | Node (`@hono/node-server`) | yes, with the adapter | yes | `guard(db)` | `pengesa/hono` |
| [Hono](docs/guides/hono.md) 4 and 5 | Bun, Deno, Cloudflare Workers | yes | no (`safeFetch` for outbound calls) | no | `pengesa/hono` |
| [Koa](docs/guides/koa.md) 2 and 3 | Node | yes, with the adapter | yes | `guard(db)` | `pengesa/koa` |
| [SvelteKit, React Router, Nuxt, Astro, any Fetch server](docs/guides/fetch.md) | Node or Edge | yes | on Node, with `--import ./pengesa.mjs` | no | `pengesa/fetch` |

<!-- /sync -->

"Unverified" means built for and documented, never run there: no deployment was made. Node <!-- sync:node -->22, 24 and 26<!-- /sync -->. Database drivers: <!-- sync:drivers -->`pg`, `postgres`, `mysql2`, `mysql`, `better-sqlite3`, `sqlite3`, `node:sqlite`, `@libsql/client`, `@neondatabase/serverless`, `mongodb`, `@prisma/client`<!-- /sync -->. Rate-limit stores: memory (default), Redis, Upstash, Workers KV.

## What it does not do

From [`docs/limits.md`](docs/limits.md), which lists every limit with an example:

- Broken access control and business logic bugs. A well-formed query for someone else's row looks like any other query, unless a detector of yours or tenant isolation covers it. Even then, a query that does not name the owner is refused or reported as a query; the row that comes back is not read.
- Volumetric DDoS. The rate limiter runs inside the process it protects.
- Stored XSS output encoding, security headers, CSP, bot fingerprinting, CAPTCHA and IP reputation are out of scope on purpose ([`docs/roadmap.md`](docs/roadmap.md)).
- What an app believes because it was sent: a cookie `role=admin`, a token it does not verify, the `Host` header in a mail, a form posted from another site (outside `guardAction` and `guardRoute`). LDAP filters and regular expressions made from a request are not looked at either.
- Supply-chain attacks and committed secrets.
- Edge runtimes get the request layer only. The sink layer needs Node.
- Transformed input. The sink check looks for a request value inside the call. pengesa follows the common transforms (URL and base64 decoding, JSON, case, whitespace); an app that splits, reverses or rebuilds the value can hide it.
- Second-order injection, and any value the server got from somewhere other than the request: a row read back from storage, a session, an OAuth profile, a page or an API response it fetched. It is checked only where the app marks it: `untrusted(row)` in a request, or in a job run through `guardJob()` in a process where pengesa is installed. Unmarked, it gets through. Marking keeps the 1,000 most recent distinct texts per request or job, plain objects and arrays only.
- Some paths stay partial: a climb followed by three or more names the app added (`join(base, value, a, b, c)`), WebSocket messages compressed with `permessage-deflate` (reported, not read), and bytes on non-WebSocket upgrades and `connect` tunnels.
- Code already running in the process can unhook everything. pengesa is not a sandbox.

Want to try it yourself? [The first ten minutes](docs/first-attacks.md) lists what people send first, from `/.env` to `?id=1 OR 1=1`, with what is blocked, what is only reported and what gets through in silence.

Every bypass attempt made so far, including the ones that worked and how each was fixed or why it is a documented limit, is in [`docs/bypass-log.md`](docs/bypass-log.md).

## Evidence

A test suite written by the detector's own author proves little, so each detector is checked against evidence its author didn't write ([`docs/benchmarks.md`](docs/benchmarks.md)):

- The SQL check was run against Postgres 17, MySQL 8.4 and SQLite themselves: <!-- sync:sql.postgres -->954,382<!-- /sync --> / <!-- sync:sql.mysql -->911,022<!-- /sync --> / <!-- sync:sql.sqlite -->737,511<!-- /sync --> cases where the engine's own parse decides whether the value changed the query. Injections the engine saw and the check missed: zero, in all three.
- Three real applications (hackathon-starter, Umami, Payload) driven through their normal flows in block mode with every sink rule on: <!-- sync:apps.requests -->1,610<!-- /sync --> requests, 0 blocked, 0 answers different from a run with pengesa off.
- Round 5 of the [bypass log](docs/bypass-log.md), against the finished product: <!-- sync:bypass.attempts -->103<!-- /sync --> attempts: <!-- sync:bypass.caught -->48<!-- /sync --> caught, <!-- sync:bypass.fixed -->48<!-- /sync --> got through and were fixed, <!-- sync:bypass.open -->7<!-- /sync --> got through and are documented limits.
- Cost on an Apple M5, Node 26: <!-- sync:cost.request -->0.025<!-- /sync --> ms for the request layer on a GET, <!-- sync:cost.prepare -->0.0008<!-- /sync --> ms added to a `better-sqlite3` `prepare`, <!-- sync:cost.start -->40<!-- /sync --> ms at start-up, <!-- sync:edge.smallest -->34.0<!-- /sync --> to <!-- sync:edge.largest -->34.5<!-- /sync --> kB gzipped on Edge.

## Compared with the alternatives

From [`docs/research.md`](docs/research.md), where each line links to the source read, and which lists the earlier work that the forge part builds on.

| | Licence | Decisions made in your process | Sees the query, command or call | Next.js App Router install |
|---|---|---|---|---|
| **pengesa** | Apache-2.0 | all of them | yes | `instrumentation.ts`, no custom server or start flag |
| Aikido Zen | AGPL-3.0, or commercial for closed-source paid services | detection yes; rate limits and block lists come from the cloud | yes | standalone output and `node -r` only |
| Arcjet | Apache-2.0 (SDK) | no: shield and rate-limit verdicts come from the hosted API | no | wrapper per route, account and key first |
| coraza-node | Apache-2.0 | yes (OWASP CRS in WASM) | no | middleware; experimental |
| ironwall | MIT | yes | yes | custom server only |

What the others do that pengesa does not: Arcjet's bot reputation and email checks, Zen's cross-instance blocking, coraza's Core Rule Set coverage. pengesa's tenant check and routes inventory answer Zen's IDOR protection and API discovery, locally. See [`docs/roadmap.md`](docs/roadmap.md).

## Safe by default

Nothing blocks until you say so: pengesa starts in monitor mode. If pengesa itself hits an internal error, it lets the request through and reports the error. `PENGESA_MODE=off` or `monitor` overrides the config at start-up, so you always have a kill switch.

It has no runtime dependencies and no vendored code, so what `npm audit` sees is all there is. It sends no telemetry and never checks for updates; the only outbound calls are the ones you configure, like a webhook or an AI provider.

Rule ids never change, the config is validated at start-up, and every event carries a schema version.

## Documentation

- [Guides](docs/guides/README.md): each framework, configuration, monitor to block, forge, recipes, skills, events and dashboard, [troubleshooting](docs/guides/troubleshooting.md)
- Reference: [commands](docs/reference/cli.md) · [API](docs/reference/api.md) · [rules](docs/reference/rules.md)
- [Architecture](ARCHITECTURE.md): the path of one request through the code, and where to start a change
- [The first ten minutes](docs/first-attacks.md) · [Limits](docs/limits.md) · [Threat model](docs/threat-model.md) · [Design](docs/design.md) · [Benchmarks](docs/benchmarks.md) · [Bypass log](docs/bypass-log.md) · [Roadmap](docs/roadmap.md)
- [Demo shop](examples/demo/README.md): a vulnerable Next.js app to attack on your machine, `pnpm demo`
- [Press kit](docs/press.md) and [brand](brand/README.md)

## Contributing and security

[`CONTRIBUTING.md`](CONTRIBUTING.md) explains the setup and how to add a rule, an adapter or a corpus case. Found a way past pengesa? That is a vulnerability: report it privately as [`SECURITY.md`](SECURITY.md) explains.

## Licence

Code: [Apache-2.0](LICENSE). Logo and media: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
