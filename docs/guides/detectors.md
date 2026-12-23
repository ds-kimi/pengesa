# Detectors of your own

The built-in rules find an attack by what it looks like: a value that breaks
out of a query, a path that climbs out of a folder. They cannot know that an
invoice belongs to one user, that a price never comes from the browser, or
that `/export` only ever runs two queries. You know that. A detector is how
you say it.

A detector looks at the request, or at a call that is about to be made: a
query, a command, a file, a connection. It returns what is wrong, or nothing.

```ts
import { neverFromClient, onlyQueries, ownedBy } from 'pengesa';
import { pengesa } from 'pengesa/express'; // or install, or any adapter

const detectors = [
  ownedBy({ id: 'app.invoice-owner', table: 'invoices', column: 'owner_id' }),
  neverFromClient({ id: 'app.order-price', routes: ['POST /api/orders'], fields: ['price'] }),
  onlyQueries({
    id: 'app.export-queries',
    routes: ['GET /api/export'],
    shapes: ['SELECT * FROM orders WHERE owner_id = $1 ORDER BY created_at'],
  }),
];

app.use(
  pengesa({ mode: 'block', rules: { 'app.invoice-owner': 'block' } }, { detectors }),
);
```

**A detector only reports until you turn it on**, one id at a time, with
`rules: { 'app.your-id': 'block' }`. Follow the same path as for the
built-in rules: [from monitor to block](monitor-to-block.md).

## Ready-made detectors

Try these first. They are less code to write and less to review.

| Detector | What it says | What it finds |
|---|---|---|
| `onlyQueries` | these routes run these queries and no other | injection, whatever brought it in |
| `ownedBy` | rows of this table are only reached by their owner | the invoice of somebody else |
| `onlyHosts` | these routes connect to these hosts | a request sent where the client chose |
| `onlyFiles` | these routes read and write here | another file of the server |
| `neverFromClient` | the server decides these fields | a price, a role or an owner that was sent |
| `sequence` | a client uses this many values, or uses one this often | ids tried in turn, a coupon used again |
| `trap` | nothing in the application has this name | somebody guessing |

`onlyQueries` and `ownedBy` read SQL. A call to MongoDB passes them unseen: write a detector
`on: 'mongo'`, as [this recipe](recipes.md#the-same-with-mongodb) does.

Each takes an `id`, `routes` and an optional `why`, shown to whoever reads the
report. A mistake in the options stops the app at start-up with a message
that names the detector.

### `onlyQueries({ id, routes, shapes, jobs })`

Write the queries as your code has them. With an ORM, paste the SQL that it logs, or the
shape an event shows. An event cuts a query at 200 characters: for a route,
`npx pengesa routes --shapes` prints all of it.
Both are compared by shape: literals and placeholders become `?`, a list of
values becomes `(?)`, and comments, case and spacing are ignored. So a longer
`IN` list passes, and a condition, a column or a table that was not there
does not. `queryShape(sql)` prints a shape.

List every query of the route, those of the session and the ORM included; in
monitor mode, the events show the ones you forgot. `BEGIN`, `COMMIT` and the
like pass. A query that cannot be read is reported and never blocked.

### `ownedBy({ id, routes, table, column })`

Every query on the table must hold `column = user` in its `WHERE` or `ON`
clause, or set it in an `INSERT`, where `user` is the id you gave to
[`setUser`](configuration.md#naming-the-user). A query on the table while
no user is set is found too: that is what a route without an auth check looks
like. If some routes show the table to everybody, or to administrators, list
the other routes in `routes`.

### `onlyHosts({ id, routes, hosts })`

Hosts are written as in [`outbound.allow`](configuration.md#outbound-allow-list):
`'api.example.com'`, `'*.example.com'`, `'db.internal:5432'`. Name the
database as well: a pool may open a connection while it serves the route.

### `onlyFiles({ id, routes, read, write })`

Absolute paths of files and folders. What a route may write it may also read.
Reading below `node_modules` passes, since a package may load a part of
itself on first use. Links are not followed, so a link inside an allowed
folder leads out of it.

### `neverFromClient({ id, routes, fields })`

Looks in the query and in a JSON or form body, at any depth, without regard to
case. `user[role]` and `user.role` hold `role`, and so does a field that holds JSON.

### `sequence({ id, routes, key, limit, window, count, across })`

```ts
import { sequence } from 'pengesa';

// Ids tried one after the other: more than 30 different invoices in ten minutes.
sequence({
  id: 'app.invoice-walk',
  routes: ['GET /api/invoices/:id'],
  key: 'params.id',
  limit: 30,
  window: '10m',
});

// A coupon used more than once in a day, whoever uses it.
sequence({
  id: 'app.coupon-replay',
  routes: ['POST /api/checkout'],
  key: 'body.coupon',
  count: 'same',
  across: 'everyone',
  limit: 1,
  window: '24h',
});
```

`key` starts with `params`, `query`, `body`, `headers` or `cookies`, or is a
function of the request. `body.order.coupon` also reads the form field
`order[coupon]`. Once over the limit, a client stays over it until
its window ends. A client is its address, so people behind one address share
a count: choose the limit with that in mind, and set `trustProxy` behind a
proxy. Counts live in one process. Three instances allow three times the limit,
and a restart starts again: this finds a series, and does not replace a
unique constraint in the database.

### `trap({ id, paths, fields })`

Paths and fields that look like yours and exist nowhere: `/api/v0/users` when
you started at `v1`, `isSuperuser` when your column is `role`. Nothing links to
them, so one use is a strong sign. A path is reported and never blocked, so
the client gets the 404 it would get anyway and does not learn that it was
seen. A field can be blocked.

Do not use a name your application had once: old clients and search engines
still ask for it.

## Writing one

```ts
import { defineDetector } from 'pengesa';

export default defineDetector({
  id: 'app.refund-limit',
  on: 'request',
  routes: ['POST /api/orders/:id/refund'],
  why: 'A refund is larger than any order we sell',
  check({ request }) {
    const { amount } = (request.body ?? {}) as { amount?: unknown };
    if (typeof amount === 'number' && amount > 5000)
      return { reason: 'a refund over 5000', value: String(amount) };
  },
});
```

| Field | Meaning |
|---|---|
| `id` | `app.` and lowercase words joined by `.` or `-`. No built-in rule starts with `app.`. |
| `on` | What it looks at, from the table below. |
| `routes` | `'GET /path'`, or `'/path'` for every method. [Path patterns](configuration.md#path-patterns), and `:name` for a segment that `request.params` then holds. Every route when left out. The signs of other routers (`[id]`, `:id?`, `:id(\\d+)`) are refused at start-up: they would match nothing. |
| `why` | What goes wrong without it. |
| `jobs` | Also run in jobs and at start-up, where `request` is undefined. `'JOB /digest'` in `routes` is the job `guardJob('digest', ...)`; `'JOB /'` is every call that belongs to no request and no job. |
| `check` | Returns `{ reason, value?, unsure? }`, or nothing to pass. Not async. |

| `on` | `call` |
|---|---|
| `request` | none: look at `request` |
| `sql` | `text`, `values`, `shape`, `tables`, `dialect` |
| `mongo` | `collection`, `method`, `filter`, `update` |
| `shell` | `command`, `args`, `shell` |
| `file` | `path`, `op` (`read` or `write`) |
| `outbound` | `host` (lower case, no dot at the end), `port` |

**With tRPC**, a route such as `'POST /api/trpc/auth.login'` also runs in a
[batch](configuration.md#path-patterns) that holds this call. Two things to know:

- The request keeps the shape tRPC gave it: `request.body` is
  `{ "0": {...}, "1": {...} }`, one entry for each call in the order of the
  address, and `request.query.input` is the same as JSON text. A `check` that reads
  `request.body.price` has to look in each entry.
- A batch is one request. `onlyQueries`, `onlyHosts` and `onlyFiles` on one
  procedure also see what the calls next to it do. Set them on
  `'/api/trpc/**'` with the queries of all, or have the client send that call alone
  (`httpLink`).

`check` is also given `user` and `tenant`, the ids of `setUser` and
`setTenant` once they were called, and `memory`. A `request` detector runs
before your handler, so it has neither: check the user in a detector of the
dangerous call, such as `sql`.

`memory` counts for you. The same key with two windows is two counts:

- `memory.hit(key, windowMs)` counts a use and returns how many this window has.
- `memory.seen(key, value, windowMs)` returns how many different values it has.
- `memory.everyone` has the same two, over every client.

Memory belongs to one detector and one client: its user, else its address.
It is bounded, and it keeps digests of the keys and values, not their text.
Let the client choose the value of `seen`, not its key: one client that fills many keys
pushes out the counts of others.

**Keep a `check` safe for hostile input.** Everything in `request` comes from
the client, and may be missing, a list, an object or a million characters
long. A `check` that throws lets the call through, and so does one that a
client makes throw on purpose.

- `reason` is logged as it is: put no value of the request in it. `value` is
  cut and redacted first.
- `unsure: true` reports the call and never blocks it.
- The first detector that refuses a request also refuses every dangerous
  call the request makes after that.

## Prove it

`npx pengesa forge check` runs a detector against attacks and normal uses that
you write next to it, and says whether the built-in rules would have been
enough. See [prove a detector](forge.md#prove-a-detector).

## When one fails

A detector that throws, or returns something else than an answer, lets the call
through. The error is reported once a minute. A detector that
fails its first twenty times is switched off and tried again once a minute, and
`pengesa doctor` says so. One that worked before stays on, so that a client who makes
it fail does not switch it off for the others.

## Where they run

`request` detectors run everywhere, Edge included. The others need the hooks
that `install()` and the Node adapters set up; on Edge they are named in one log
line at start-up. A `request` detector sees the parsed body, so it runs once
the body has arrived. When the handler never reads the body, it runs as
the handler begins to answer, and can still refuse.

In Next.js a file is loaded by the first request that needs it, so what
`lib/db.ts` does while it loads (creating tables, filling them, a first query)
belongs to that request. A detector that refuses it stops the file from loading,
and every page that needs it answers 500 until the next start. In monitor mode
the event shows it. Do such work in a script, before the server starts.

What detectors do not see is in [limits](../limits.md#detectors-of-the-application).
