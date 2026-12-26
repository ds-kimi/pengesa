# Configuration

Every adapter takes the same config object as its first argument, and the
same install options as its second:

```ts fragment
pengesa(config, options);
```

The config is validated at start-up. An unknown key or a wrong type stops
the app with a message that names the key: a typo in a security setting
should not pass silently.

What is valid and still protects nothing is a warning, in the start-up line and in
`npx pengesa doctor`: a rule id that no rule has, a detector named in `rules` and never
passed, an `allow` entry that matches every request, an unknown name in the options, a
rule set to `'block'` whose hook is turned off, `waves.block` without `wave.scan` (or the
other way round), `tenant.sink` without `tenant`. On Edge and in front of a Fetch server,
the settings that only Node applies are named too. It does not stop the app, so that an
upgrade never does.

`doctor` adds, as notes, what only a running app shows: `tenant`, `deny.users` or a limit
by user when no request called `setTenant` or `setUser`, and a rule set to `'block'` that
no hook of this app asks. It also names a rate limit, a `restrict` entry or a detector on whose
path no request came yet, a page below a `restrict` path that is open to everybody, and a
script that starts the app without the preload file.

## The config

```ts
import type { PengesaConfig } from 'pengesa/next'; // or any adapter

const config: PengesaConfig = {
  mode: 'monitor',
  rules: { 'sqli.sink': 'block' },
  allow: [{ path: '/admin/sql-console', rules: ['sqli.request'] }],
  deny: { ips: ['203.0.113.0/24'] },
  trustProxy: 1,
  rateLimits: [{ id: 'login', path: '/api/login', methods: ['POST'], limit: 5, window: '1m' }],
  body: { maxBytes: 1024 * 1024 },
  timeBudgetMs: 20,
};
```

| Key | Default | What it does |
|---|---|---|
| `mode` | `'monitor'` | `monitor` reports and blocks nothing. `block` blocks on **stable** rules, and on any rule set to `'block'` in `rules`. `off` does nothing. |
| `rules` | `{}` | Per-rule setting by id: `'off'`, `'monitor'` or `'block'`. A rule set to `'block'` blocks in monitor mode too. |
| `allow` | `[]` | Skip rules for matching requests. Each entry has `path`, `ip` and `rules`; every field given must match. Without `rules`, every rule is skipped there, so name them. An entry with `ip` needs `trustProxy` behind a proxy, or it matches every client through the proxy; pengesa warns at startup and in `doctor`. |
| `deny.ips` | `[]` | Addresses or CIDR ranges refused under the stable rule `ip.deny`. |
| `deny.users` | `[]` | User ids refused under the stable rule `user.deny`, once `setUser` names them (Node). Checked when `setUser` runs and at every sink after it. |
| `deny.userAgents` | `[]` | User agents refused under the stable rule `ua.deny`: case-insensitive substrings (`'badclient'`), or the named groups `'group:ai-crawlers'` (GPTBot, ClaudeBot, CCBot, PerplexityBot, Bytespider, Amazonbot, meta-externalagent, …) and `'group:seo-crawlers'` (AhrefsBot, SemrushBot, MJ12bot, DotBot, …). Only crawlers that announce themselves; `/robots.txt` and `/.well-known/*` are always served. An unknown group stops the app at startup. |
| `restrict` | `[]` | Paths only some addresses may reach: `[{ path: '/admin/**', ips: ['10.0.0.0/8', 'fd00::/8'] }]`. A request to a matching path from an address outside `ips` is refused under the stable rule `ip.restrict`. Needs `trustProxy` behind a proxy; pengesa warns at startup and in `doctor`. |
| `trustProxy` | `false` | How many proxies in front of the app may set `X-Forwarded-For`: `false`, a count, `true` (any), or a list of proxy addresses. See below. |
| `rateLimits` | `[]` | Sliding-window limits, under the stable rule `ratelimit`. `window` is milliseconds or `'30s'`, `'1m'`, `'1h'`. `key` is what a request is counted under: `'ip'` (default), `'user'` (the id given to `setUser`, Node), or a function `(request) => string \| undefined`; `undefined` means not counted. `count: 'failures'` counts only responses of 400 or more (see below). |
| `body.maxBytes` | 1 MiB | How much of a body is read for inspection. A request past it that then reaches a sink is reported under `input.untracked` (preview; set it to `'block'` to refuse those). |
| `timeBudgetMs` | 20 | Inspection gives up after this long and allows. |
| `waves.block` | not set | With `rules: { 'wave.scan': 'block' }`, refuses an address that ran an attack wave for this long (`'10m'`), in this instance only. See [attack waves](events-and-dashboard.md#attack-waves). |
| `outbound.allow` | not set | Hosts the app may connect to (Node, and `fetch` from `pengesa/fetch`): names, `'*.example.com'` (subdomains, not the bare name) and `'host:port'`. A connection to any other host is reported under the stable rule `outbound.deny`, and refused before it opens when that rule blocks. Not set: no host is checked. `doctor` lists the hosts the app connected to. See below. |
| `commands.allow` | not set | Programs the app may start while it serves a request or a job (Node): a name (`'ffmpeg'`) or an exact path (`'/usr/bin/git'`). Any other is reported under the preview rule `shell.deny`, and refused once you set that rule to `'block'`. `[]` for an app that starts none. Not set: no program is checked. `doctor` lists the programs the app started. See [below](#programs-the-app-may-start). |
| `tenant` | not set | Tenant isolation (Node): `{ column: 'tenant_id', tables?: [...], ignore?: [...] }`, or `setting: 'app.tenant_id'` in place of `column` for an app that uses the row-level security of Postgres. In a request where `setTenant(id)` was called, a query on a checked table that does not filter `column` on that id, or that runs while the setting does not hold it, is reported under `tenant.sink` (preview). `tables` limits the check (every table when absent); `ignore` leaves tables out. A name may have its schema (`sales.invoices`). See below. |

### Rule levels

Each rule is `stable` or `preview` ([design, D15](../design.md)). A new rule
ships as preview: it reports, and blocks only once you set it to `'block'`
by name. It is promoted in a later release, after it has run against the
corpus and real traffic. So a patch release that adds a rule never starts
blocking your traffic overnight.

Stable today: `ip.deny`, `ip.restrict`, `ua.deny`, `outbound.deny`, `user.deny`, `ratelimit`, `csrf.origin`. Every detection rule
(`sqli.sink`, `shell.sink`, `shell.deny`, `code.sink`, `path.sink`, `ssrf.sink`, `nosqli.sink`, `tenant.sink`, the
request rules, the CVE and probe rules) is preview.

Rule ids are permanent and never reused, so an allow list written today
keeps meaning the same thing.

### Path patterns

Used by `allow[].path`, `restrict[].path` and `rateLimits[].path`:

- `/login` matches that path (a trailing slash is ignored);
- `*` matches one segment: `/users/*` matches `/users/42`;
- a final `**` matches the rest: `/api/**` matches `/api`, `/api/` and `/api/a/b`.

Matching ignores case and runs on the decoded, normalised path, so
`/LOGIN` and `/a/../login` count as `/login`.

**tRPC.** A client of tRPC joins its calls in one address,
`/api/trpc/user.me,auth.login?batch=1`. With `batch` in the query, each name is read
as a path of its own, so what you set on `/api/trpc/auth.login` holds in a batch too:

```js
restrict: [{ path: '/api/trpc/admin.users', ips: ['10.0.0.0/8'] }],
rateLimits: [{ id: 'login', path: '/api/trpc/auth.login', limit: 5, window: '1m' }],
```

- One restricted call refuses the whole batch: it is one request.
- A rate limit with a `path` counts every call the path is for. Twenty times
  `auth.login` in one address is twenty tries, and a page that makes ten calls
  counts ten under `/api/trpc/**`. A limit without a `path` counts requests.
- An `allow` entry opens a batch only when it matches every call.
- The standalone server with a `basePath`, and `fetchRequestHandler` with no router
  in front, also run `auth.login` for an address of the same length, such as
  `/zzz/zzzz/auth.login`. Answer 404 to it yourself: see
  [the limits](../limits.md#per-route-address-restriction).

### The client address

pengesa never guesses it ([D6](../design.md)). By default it is the address
of the TCP connection. Behind a load balancer that is the balancer, so
every client shares one rate limit. Set `trustProxy` to the number of
proxies you run, and only those: a client can write any
`X-Forwarded-For` it likes, and trusting one hop too many lets it pick its
own address. `npx pengesa doctor` warns when forwarded traffic arrives
with `trustProxy` off.

On Vercel and Cloudflare the platform's own header is used. Elsewhere on
Edge, pass `clientIp` in the options.

## Install options

The second argument. On Node adapters (`pengesa/next` `register`,
`pengesa/express`, `pengesa/fastify`, `pengesa/hono` on Node, and
`install` from `pengesa/node`):

| Option | Default | What it does |
|---|---|---|
| `sinks` | stdout | Where events go: `stdoutSink()`, `fileSink()`, `webhookSink()`, `slackSink()`, `discordSink()`, or your own. See [events](events-and-dashboard.md). |
| `store` | memory | Rate-limit counters. See [stores](rate-limit-stores.md). |
| `rules` | the default pack in every adapter; **none** in `install` from `pengesa/node` | The list of request rules. Rarely needed. With `install` alone, deny lists, rate limits, your detectors and the sink layer run, and no request rule (`probe.*`, `sqli.request`, ...). See [with a preload file](express.md#or-with-a-preload-file). |
| `detectors` | none | Your own checks on requests and dangerous calls. They report until `rules` sets their id to `block`. See [detectors](detectors.md). |
| `hooks` | all on but `eval` | `{ dispatch, childProcess, outbound, fs, code }`, each `false` to leave that part of Node alone. `code` checks what `Function` and `vm` compile (rule `code.sink`). `eval: true` also replaces `globalThis.eval`, which turns every direct `eval` into an indirect one ([limits](../limits.md#javascript-code)). |
| `blockResponse` | JSON or HTML 403 (429 on a rate limit) | Chooses the answer to a blocked request. It receives the `status` and `responseHeaders` pengesa would use; return `undefined` to keep them. It cannot wait: for an async function, one that throws or an answer no server can send, the default is used and the console says so once. |
| `log` | `console.log` | Where the start-up line goes; `false` for none. |
| `status` | dev only | File `pengesa doctor` reads. In production set `PENGESA_STATUS_FILE` to opt in. |
| `onError` | `console.error` | Internal errors (pengesa failed open) and sink failures. |

## Naming the user

```js
import { setUser } from 'pengesa/node'; // also from each adapter

app.use(async (req, res, next) => {
  if (req.session?.userId) await setUser({ id: req.session.userId });
  next();
});
```

`setUser` (Node) attaches a user to the request being served. Events then
carry `user: { id }`, only the id. A user on `deny.users` is refused there
(it throws `PENGESA_BLOCKED` and the 403 is already sent) and at every
sink after it. Rate limits with `key: 'user'` are counted when `setUser`
runs, since the request layer runs before your auth code; await it so a
429 can still replace your answer. A request counts once for a user, however
often it names them. Outside a request `setUser` does nothing.

## Counting failures only

```js
rateLimits: [{ id: 'login', path: '/api/login', limit: 5, window: '15m', count: 'failures' }]
```

With `count: 'failures'` a request is counted when its response finishes
with a status of 400 or more; the check before the handler only reads
the count. Five failed sign-ins refuse the sixth request, right password
or not, until the window frees a slot; successful sign-ins never count.
pengesa's own refusals (403, 429) are not counted. Works with any `key`,
`'user'` included.

Node only (`install`, `register`, the adapters on Node), because the
response status must be seen. In `pengesa/fetch`, `withPengesa` and on
Edge such a limit stops the app at start-up with a config error. The
Next guards take `rateLimit: { count: 'failures' }` too: there a failure
is a response of 400 or more other than 429, or a thrown error, a refused
`auth` included. A call that ends in `redirect()` is not a failure: return an
error from a sign-in that fails, a redirect back to the form is not counted.

## Outbound allow list

```js
outbound: { allow: ['api.stripe.com', '*.amazonaws.com', 'db.internal:5432', 'localhost'] }
```

Every connection the app opens (`http`, `https`, `fetch`, `net.connect`,
database and cache clients) is matched by the host name it dials, before
it is resolved. A name compares without case or trailing dot; an entry
without a port allows every port. A host missing from the list is reported
once per request under `outbound.deny`; in `mode: 'block'` (or with the
rule set to `'block'`) the connection fails with a `PENGESA_BLOCKED` error
and never opens. Connections made outside any request or `guardJob()`
(start-up, timers) are noted for `doctor` but not refused.

To write the list, run the app without it, use it, then run `pengesa
doctor`: it lists up to 200 hosts the app connected to, and with the list
set, the ones it does not cover.

## Programs the app may start

```js
commands: { allow: [] }          // this app starts no program
commands: { allow: ['ffmpeg'] }  // only this one
```

This stops an exploit that starts a program, which is what most do after a hole
in a framework lets them run code. It does not hold back code that was written
to get around pengesa: that runs in the same process and can unhook it, read
files and open connections. For connections, see
[`outbound.allow`](#outbound-allow-list).

Each program that `child_process` is about to start while the app serves a
request or a `guardJob()` is compared with the list, before the check for a
request value in its command. One that is missing is reported under
`shell.deny`, once per request. The rule is preview: it refuses only with
`rules: { 'shell.deny': 'block' }`, and then the call throws a
`PENGESA_BLOCKED` error and nothing starts.

- **A name is a name, a path is a path.** `'ffmpeg'` allows `ffmpeg`, not
  `/tmp/ffmpeg`. `'/usr/bin/git'` allows that path as the call writes it, not `git`.
- **A line for a shell** (`exec`, or `shell: true`) passes when every program in
  it is on the list. The shell of `exec` itself need not be, unless the call
  names an unusual one; `spawn('sh', ...)` needs `'sh'`. Commands of the shell
  such as `cd` and `echo` count as programs.
- **A line that cannot be read whole does not pass**: `$( )`, backquotes,
  parentheses, a here-document, a variable set in front (`PATH=... ffmpeg`).
  Use `execFile` with the arguments as a list, and its `env` option.
- **`fork()`** counts as `'node'`, or as the `execPath` it is given.
- **`const run = promisify(execFile)` at the top of a file** that is loaded before pengesa
  starts is never compared. The [preload file](express.md#or-with-a-preload-file) comes
  before every file.
- **What a listed program does is not checked.** With `'node'`, `'sh'`, `'env'`
  or `'find'` on the list, anything can be started through it.

To write the list, run the app without it, use it, then run `pengesa doctor`: it
prints the list to paste, from up to 200 programs. Read it first: what an
attacker started is on it too. Do this before the rule blocks: a framework can
start a program of its own on the first request, as Payload does with `git`. What the app starts outside a request, at
start-up or by a timer, is neither listed nor refused.

## Tenant isolation

There are two ways to keep the rows of one customer from another, and `tenant` checks
either. Give it one of the two, not both:

| Your app | Write | What is checked |
|---|---|---|
| puts `tenant_id = ...` in every query | [`column`](#a-column-in-every-query) | each query has that condition, with the tenant of the request |
| tells Postgres who the tenant is, and the policies of the tables filter | [`setting`](#row-level-security) | the connection was told the right tenant, and the policies hold the app |

With row-level security, `column` would report nearly every query, since none of them
needs the condition. If you start from nothing on Postgres, row-level security is the
safer of the two: a query somebody forgets to filter shows nothing.

Both begin the same way, once your auth code knows the account:

```js
// also from pengesa/express, fastify, hono, next
import { setTenant, withoutTenant } from 'pengesa/node';
setTenant(session.accountId);

// a query that spans accounts on purpose
await withoutTenant(async () => await db.select().from(invoices));
```

Requests that never call `setTenant` (sign-in, public pages, health
checks) are not checked. [Limits](../limits.md#tenant-isolation).

### A column in every query

```js
// pengesa config
tenant: { column: 'tenant_id', tables: ['invoices', 'projects'], ignore: ['plans'] }
```

From `setTenant` on, each query the request makes through a hooked driver
is read before it runs. A `SELECT`, `UPDATE` or `DELETE` on a checked table
needs `column = <tenant>` among the conditions joined by `AND` at the top of
its `WHERE` (or of the `ON` of a join, for the joined table); an `INSERT`
needs the column in its list, set to the tenant in every row. The value may
be a literal or a bound parameter: `$1` (pg, postgres.js), `?` (mysql, mysql2,
SQLite) and named parameters are read from the values the driver was given.
A query that misses the filter, or filters on another tenant, is reported
under `tenant.sink`, and refused once you set `rules: { 'tenant.sink':
'block' }`. A query the check cannot read (a subquery, a CTE, `UNION`, a
top-level `OR`, `INSERT ... SELECT`) is reported with `unsure` in the reason
and never refused.

MongoDB: the filter of `find`, `findOne`, `update*`, `delete*`,
`count*`, `distinct`, `replaceOne` and `findOneAnd*`, or the `$match` that
begins an `aggregate`, must hold `{ [column]: tenant }` (or `{ $eq: tenant }`) at
the top level or in a top-level `$and`. For a pipeline that begins with
`$geoNear`, `$vectorSearch` or `$search`, it is the `query` or `filter` of that
stage, or a `$match` right behind it.

### Row-level security

For an app that opens a transaction, tells Postgres the tenant, and lets the policies filter:

```js
// the app
await db.transaction(async (tx) => {
  await tx.execute(sql`select set_config('app.tenant_id', ${session.accountId}, true)`);
  return tx.select().from(invoices);
});

// pengesa config
tenant: { setting: 'app.tenant_id', ignore: ['plans'] }
```

`setting` is the name your policies read with `current_setting('app.tenant_id')`. Two
things are checked for each query of a request with a tenant.

**The connection was told the right tenant.** pengesa follows what the app sends on each
connection of `pg` (also under Drizzle, Prisma's `pg` adapter, and `Pool` and `Client` of
Neon): `set_config`, `SET`, `RESET`, transactions and savepoints. A query on a checked
table is reported when the setting holds another tenant, was never set there, or was set
for a transaction that has ended. The last two are what a pooled connection does to an app
that forgets one `set_config`. Subqueries, CTEs and `UNION` are fine here, as the policies
hold inside them. When the value cannot be told, the reason says `unsure`, and the query is
never refused.

Keep the `true` of `set_config`: the value then ends with the transaction. Behind a pooler
that shares its connections, such as PgBouncer in transaction mode, one set for the session
may reach the queries of another customer, and pengesa does not see it.

**The policies hold the app.** Row-level security does nothing for a table where it is off,
for a superuser, for a role with `BYPASSRLS`, and for the owner of a table without `FORCE`.
pengesa asks the database for this, and reports each query on a table left open. It is the
only query pengesa ever sends, and it goes out only with `setting`: it reads the catalog,
through the pool of your app and so with its role, a moment after the first query with a
tenant, outside every request and transaction. No request waits for it. While something is
wrong it asks again, at most once a minute, so a table you repair is no longer reported.
`npx pengesa doctor` says which tables are held, what is open with the SQL that repairs it,
and what could not be verified.

What to put in `ignore`: tables with no tenant (plans, countries), tables of a library such
as a job queue (`'pgboss.job'`), and tables whose policies read another setting, such as the
sessions of a person. Without that, each query on one is reported. Then set
`rules: { 'tenant.sink': 'block' }` to refuse what is sure.

## Rate-limit answer

A request refused by `ratelimit` (in `rateLimits` or a guard's `rateLimit`)
gets **429**, not 403, with:

- `Retry-After`: seconds until the window frees a slot, rounded up;
- `RateLimit-Policy: <limit>;w=<window seconds>` and
  `RateLimit: limit=<n>, remaining=0, reset=<seconds>` (IETF draft headers).

Every other block keeps 403. A server action has no response to carry them:
it throws the block as before, with a `retry` field on the error.

## Environment

| Variable | Effect |
|---|---|
| `PENGESA_MODE` | `off` or `monitor`: overrides the config at start-up. The kill switch, read [when pengesa starts](monitor-to-block.md#6-if-something-breaks). `block` is not accepted, so the variable can only make pengesa less strict. |
| `PENGESA_STATUS_FILE` | Where the running app writes its status for `doctor`. |

## Allow entries for false positives

Each event in the dashboard and the report comes with an allow entry to
copy. It is narrow on purpose: the path and the rules that matched,
never a bare `{ path }` that would turn everything off there.

```ts fragment
allow: [{ path: '/api/notes', rules: ['sqli.request'] }],
```

If a sink rule reports a call that is not an attack, that is a bug in
pengesa: please open a "False positive" issue on the repository as well as
allowing it.
