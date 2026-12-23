<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/lockup-on-dark.svg">
    <img src="brand/lockup-on-light.svg" alt="pengesa" width="320">
  </picture>
</p>

<p align="center"><strong>AI agents read your code and write security checks for your app alone.<br>A check that fails its tests is thrown out.</strong></p>

Ann is signed in. She changes `/api/invoices/1` to `/api/invoices/2`, and reads Bob's invoice. The query is parameterised, so nothing was injected, and no general rule can object: only your app knows that an invoice belongs to one person.

Is there a route like that in yours? This reads your code, runs none of it, sends nothing, and needs no set-up:

```sh
npx pengesa forge map
```

![A terminal, six steps on a small invoice app. Ann asks for invoice 2 and gets one that belongs to Bob. npx pengesa forge map lists the route GET /api/invoices/:id with no check of the caller in sight. A detector of nine lines says that an invoice belongs to its owner_id. npx pengesa forge check answers proved. With the detector set to block, the same request gets a 403. With the owner added to the query, Ann gets her own invoice, and null for the one of Bob.](docs/media/forge.gif)

*A real run on [an app of 25 lines](docs/guides/forge.md#follow-it-once), rebuilt by `pnpm media`.*

pengesa is an open-source package for Next.js, Express, Fastify, Hono and Koa. It runs inside your app and stops attacks at the dangerous call: the query, the command, the file, the connection. It comes with rules for the attacks every app gets, and with a way to make the ones only yours needs. No account, no outside service, and nothing is blocked until you say so.

## Start with the routes that check nobody

On the app above, the command prints:

```text
invoices · Express · 1 file read

  1 way into this app: 1 route
  1 may reach a database, a file, a command or another server

  Look here first: 1 way in with no check of the caller in sight

    GET /api/invoices/:id                         server.js:15
        db.prepare  server.js:16
```

It is a list of places to look at, not of holes: a public search page belongs on it too. You know which ones should not be there.

It goes by names such as `auth()` or `requireUser()`, in the route or in the middleware before it, and cannot know whether that check is a good one. On Umami, a real app of 1,276 files, it took under a second and [found the same 216 routes as a full parser](docs/benchmarks.md#does-pengesa-forge-map-see-what-is-in-the-code).

## Let a team of agents write the checks

```sh
npx pengesa skills
```

This copies instructions for the coding agent you already use (Claude Code, Codex, Cursor or OpenCode). Then tell it: **"Forge detectors for this app."**

1. One agent writes down the rules of your app: who owns what, who sets a price, what is used once. You correct the list.
2. Others follow each route, from the request to the database, looking for a rule the code forgot.
3. Others write a *detector* for each: a small file that states the rule, and watches it while your app runs.
4. Others, who wrote none of them, try to get past each detector, and to make it stop a real user.

You get a report of the holes, each with its fix, and detectors short enough to read:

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

**The fix goes in your code:** here, `AND owner_id = ?` in the query. **The detector keeps it there.** If somebody, or an agent, takes the owner out of that query one day, the detector reports it. Set to `block`, it refuses the query before it runs, and Bob's invoice stays with Bob.

No agent decides which detectors stay. A command does:

```text
$ npx pengesa forge check
  proved     app.invoice-owner  pengesa/detectors/invoice-owner.js
             2 attacks caught, 2 that nothing else refuses; 5 normal cases let through
```

"Proved" means just that: it caught every attack in its test, let every normal visit through, and caught something that no other rule does. It does not mean the rule is right. An agent wrote the test too, so read a detector as you would read any other code, [in this order](docs/guides/forge.md#read-one-in-review).

**What it costs.** Your agent says how many agents and about how many tokens before it starts, and waits for your yes. Four runs on small apps and on a part of a real one took 10 to 20 minutes and 6 to 11 USD each, at list price.

**Where the agents are not.** In your running app. They work when you ask, on your machine, and your code goes where your coding agent already sends it. What runs in production is plain code in your repository: no AI judges your traffic. They are told not to change the code of your app, and a detector only reports until you turn it on.

No coding agent? Start from [ten recipes](docs/guides/recipes.md), or [write one by hand](docs/guides/forge.md#follow-it-once) in about ten minutes. In CI, `npx pengesa forge check --changed` asks about each new route.

In December 2026 we searched for another open-source tool for Node that keeps only proved checks for one app and runs them inside it, and found none. Parts of the idea are older: [what we found, and what came close](docs/research.md#earlier-work-on-checks-made-for-one-application).

## What the agents stopped, and what they missed

A small clinic app was kept aside, with <!-- sync:clinic.holes -->10<!-- /sync --> holes planted in it. The agents saw it once, at the end:

| On the clinic | |
|---|---|
| Attacks stopped by the built-in rules alone | <!-- sync:clinic.builtin -->0<!-- /sync --> of <!-- sync:clinic.holes -->10<!-- /sync --> |
| **Attacks stopped with the detectors of the agents** | **<!-- sync:clinic.stopped -->6<!-- /sync --> of <!-- sync:clinic.holes -->10<!-- /sync -->** |
| Holes named in their report, each with a fix | <!-- sync:clinic.named -->10<!-- /sync --> of <!-- sync:clinic.holes -->10<!-- /sync --> |
| Normal visits served | <!-- sync:clinic.visits -->10<!-- /sync --> of <!-- sync:clinic.visits -->10<!-- /sync --> |

The four that got through:

- **Two were Ann and Bob again:** one record of somebody else, from a query that does not name its owner. A detector sees `WHERE id = 2`, and not whose row comes back, so it cannot tell Ann from Bob until the query names the owner. The report gave that fix. Until it is made, going through many records is reported, and opening one is not.
- **Two were seen and only reported,** because nobody was there to answer a question of the agents, such as "may a doctor prescribe in the name of a colleague?"

On a part of Umami, a real app, the detectors refused none of <!-- sync:umami.requests -->717<!-- /sync --> normal requests. Each figure is one run with one model, and the clinic was written for this project: [how it was measured](docs/forge-results.md).

## The attacks every app gets

SQL and NoSQL injection, shell commands, `../` in a path, requests to private addresses: for these the rules are built in, and need no agent.

They look at the call and not only at the request. A search for `O'Brien` is not an attack, and neither is a SQL tutorial. pengesa acts when a value from the request *changes what the call does*: it closes a quoted text, adds a command, walks out of a folder. A parameterised query passes, whatever it contains. When a call is refused, the query is never sent and the visitor gets a 403.

![A terminal sends a SQL injection to a demo shop with pengesa off, and the shop answers with two users' password hashes. npx pengesa init sets pengesa up. The same request in block mode gets a 403, and the shop log says pengesa blocked it at the SQLite query. The local dashboard lists the blocked events and opens the one for the search, showing the rule, the reason and the value. An end card shows four attacks exploited with pengesa off and safe in block mode, with normal traffic going through in both.](docs/media/demo.gif)

*The same SQL injection against a Next.js demo shop, without pengesa and in block mode. A real run, rebuilt by `pnpm media`.*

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

Use the app for a minute, then ask what is protected:

```sh
npx pengesa doctor
```

It says that your database, files or commands are watched only once it has seen a real call go by. When it never does, a bundler has usually put the database driver out of reach, and [`guard(db)`](docs/guides/troubleshooting.md) brings it back.

Monitor mode only reports. When the reports look right, turn on the rules you have watched, one by one and by name. `mode: 'block'` without names turns on only rate limits, deny lists and cross-site checks, because the other rules are new and still marked `preview`:

```ts
pengesa({ mode: 'block', rules: { 'sqli.sink': 'block', 'path.sink': 'block' } });
```

To undo a bad block without a deploy, set `PENGESA_MODE=off` and restart.

On Express, Fastify, Hono, Koa or plain Node, `init` writes `pengesa.mjs`, which you load with `node --import ./pengesa.mjs`. The [guides](docs/guides/README.md) add the adapter of each framework, which the rules on requests need, and go [from monitor to block](docs/guides/monitor-to-block.md) step by step.

## Will it run on yours?

Node <!-- sync:node -->22, 24 and 26<!-- /sync -->, with <!-- sync:drivers -->`pg`, `postgres`, `mysql2`, `mysql`, `better-sqlite3`, `sqlite3`, `node:sqlite`, `@libsql/client`, `@neondatabase/serverless`, `mongodb`, `@prisma/client`<!-- /sync -->. On an Edge runtime only requests are checked: queries, commands and files need Node. We have never run it on Vercel functions: they are built for and documented, not tested.

<details>
<summary><strong>Each framework, and what works on it</strong></summary>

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

"Unverified" means built for and documented, never run there. Rate-limit stores: memory (default), Redis, Upstash, Workers KV.

</details>

## What it does not do

The short list. [`docs/limits.md`](docs/limits.md) has every limit, with an example.

- **Find the rules of your app by itself.** Without a detector or [tenant isolation](docs/guides/configuration.md#tenant-isolation), a correct query for the row of somebody else looks like any other. With one, the query is checked, and the row that comes back is not read.
- **Follow a value everywhere.** One that comes back from storage, a session or another server is checked only where you mark it with `untrusted()`. One that your app cuts, reverses or rebuilds can be lost.
- **Check what your app believes:** a cookie `role=admin`, a token it does not verify, the `Host` header in a mail, a form posted from another site (outside `guardAction` and `guardRoute`).
- **Stop a flood.** The rate limiter runs inside the process it protects.
- **Hold back code that already runs in your process.** It can unhook everything: pengesa is not a sandbox.
- **Replace the rest:** encoding against stored XSS, security headers, CAPTCHA, bot and address reputation, dependencies and committed secrets.
- **Read everything:** not LDAP filters, not regular expressions made from a request, not compressed WebSocket messages (these are reported), and not [some long file paths](docs/limits.md#file-paths).

Want to attack it? [The first ten minutes](docs/first-attacks.md) says what is blocked, what is only reported, and what gets through in silence.

## Why believe any of this

A test written by the author of a check proves little. So the checks were put in front of things that do not care who wrote them ([`docs/benchmarks.md`](docs/benchmarks.md)):

- **The databases themselves.** An injection is a value that the database reads as a part of the query. Postgres judged <!-- sync:sql.postgres -->954,382<!-- /sync --> cases, and pengesa missed none where the value had become more than one word or sign of the query. MySQL and SQLite gave the same result. A single one, such as a column name, [is let through](docs/limits.md#one-token-is-allowed), even where it matches every row.
- **Three real apps.** hackathon-starter, Umami and Payload, in block mode with every rule on calls: <!-- sync:apps.requests -->1,211<!-- /sync --> normal requests, none blocked.
- **Our own attacks.** Of <!-- sync:bypass.attempts -->103<!-- /sync --> attempts on the finished product, <!-- sync:bypass.caught -->48<!-- /sync --> were caught, <!-- sync:bypass.fixed -->48<!-- /sync --> got through and were fixed, and <!-- sync:bypass.open -->7<!-- /sync --> still get through. All are in the [bypass log](docs/bypass-log.md).
- **A clock.** It adds <!-- sync:cost.request -->0.025<!-- /sync --> ms to a GET request and <!-- sync:cost.prepare -->0.0008<!-- /sync --> ms to a `better-sqlite3` query, on an Apple M5.

**If pengesa fails, your app does not.** On an error of its own, it lets the request through and reports it. It has no runtime dependencies and no install script, sends no telemetry and never looks for updates. The only calls it makes are the ones you configure, such as a webhook.

## Compared with the others

Read in their source; each line has its link in [`docs/research.md`](docs/research.md).

| | Licence | Decisions made in your process | Sees the query, command or call | Next.js App Router install |
|---|---|---|---|---|
| **pengesa** | Apache-2.0 | all of them | yes | `instrumentation.ts`, no custom server or start flag |
| Aikido Zen | AGPL-3.0, or commercial for closed-source paid services | detection yes; rate limits and block lists come from the cloud | yes | standalone output and `node -r` only |
| Arcjet | Apache-2.0 (SDK) | no: shield and rate-limit verdicts come from the hosted API | no | wrapper per route, account and key first |
| coraza-node | Apache-2.0 | yes (OWASP CRS in WASM) | no | middleware; experimental |
| ironwall | MIT | yes | yes | custom server only |

Take another one when you need what pengesa does not have: bot reputation and email checks (Arcjet), blocking a user [from a dashboard](https://help.aikido.dev/zen-firewall/zen-features/blocking-users-with-zen-firewall) on all your servers (Zen), the Core Rule Set (coraza-node), forms from another site [refused on every framework](https://github.com/D24-Fintech-Group/ironwall/blob/1e1d519/lib/csrf.js) (ironwall), or holes found [from ordinary traffic](https://docs.datadoghq.com/security/code_security/iast/), before an attack (Datadog).

## Everything in it

<details>
<summary><strong>All the features, each with its guide</strong></summary>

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

</details>

<details>
<summary><strong>All the commands</strong></summary>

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

</details>

- **Use it:** [guides](docs/guides/README.md) · [commands](docs/reference/cli.md) · [API](docs/reference/api.md) · [rules](docs/reference/rules.md) · [troubleshooting](docs/guides/troubleshooting.md)
- **Judge it:** [design](docs/design.md) · [threat model](docs/threat-model.md) · [limits](docs/limits.md) · [benchmarks](docs/benchmarks.md) · [bypass log](docs/bypass-log.md) · [roadmap](docs/roadmap.md)
- **Attack it on your machine:** the [demo shop](examples/demo/README.md), a vulnerable Next.js app, with `pnpm demo`
- **Change it:** [`ARCHITECTURE.md`](ARCHITECTURE.md) · [`CONTRIBUTING.md`](CONTRIBUTING.md) · [press kit](docs/press.md) · [brand](brand/README.md)

Found a way past pengesa? Report it privately, as [`SECURITY.md`](SECURITY.md) explains.

Code under [Apache-2.0](LICENSE), logo and media under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

**Run `npx pengesa forge map` on your app.** If it shows you a route you had forgotten, a star helps the next person find it.
