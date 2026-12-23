# Events, dashboard and report

Every finding is an event: one JSON object with a `schema` version, the
mode, the request (method, path, client address, user agent) and the
findings (rule id, level, action, reason, where the value came from, the
value, truncated and with secrets redacted).

```json
{"pengesa":{"schema":1,"type":"block","mode":"block","request":{"method":"GET","path":"/api/search","ip":"127.0.0.1"},"findings":[{"ruleId":"sqli.sink","level":"preview","action":"block","wouldBlock":true,"reason":"SQL injection in a sqlite query (better-sqlite3): value closes a quoted SQL string","source":"query","key":"q","value":"x' OR 1=1 --","at":"lib/search.ts:14","via":["app/api/search/route.ts:9"]}]}}
```

`type` is `block` (the request or call was stopped), `flag` (reported
only) or `error` (pengesa failed open). In monitor mode `wouldBlock` says
what block mode would have done.

## The line that made the call

`at` is the line of your code that made the dangerous call, and `via` up to
three lines that led to it, nearest first. There is nothing to turn on. Files
are named from the folder the app was started in; a path of the machine is
never in an event.

A line that is not known for sure is left out, since a wrong one costs more
than none:

| The app | `at` |
|---|---|
| Node on the files you wrote, or through a loader such as `tsx` | yes |
| Next.js built with Turbopack | yes, by the source maps it writes beside each file |
| Next.js built with webpack | only with `experimental: { serverSourceMaps: true }` in `next.config` |
| Another bundler or a compiler | with a source map beside each file (`main.js.map`) |

Some calls have no line whatever the app: queries of Prisma, of `postgres` and
most of Drizzle, which are sent when something awaits them and not where they
are written; `mysql` through a pool; and `fetch` inside Next.js. A finding
about the request as a whole, such as a rate limit, has none either.

## Where events go

The `sinks` option. Default: stdout, one line per event, which most log
collectors already pick up.

```ts
import { slackSink, stdoutSink, webhookSink } from 'pengesa';
import { fileSink, install } from 'pengesa/node'; // or any adapter

install(config, {
  sinks: [
    stdoutSink(),
    fileSink(), // .pengesa/events.jsonl, rotated at 10 MiB, 5 kept
    webhookSink({ url: 'https://logs.example.com/pengesa', secret: process.env.PENGESA_HOOK }),
    slackSink(process.env.SLACK_WEBHOOK!),
  ],
});
```

| Sink | Where |
|---|---|
| `stdoutSink()` | `{"pengesa": event}` per line on stdout |
| `fileSink({ path, maxBytes, keep })` | The same lines in a file, created owner-only, rotated by renaming. Several processes can share one file. Node only, from `pengesa/node`. |
| `webhookSink({ url, secret, format })` | POSTs `{ schema, events }` per batch, `Authorization: Bearer <secret>` |
| `slackSink`, `discordSink` | A few short lines per batch to an incoming webhook. Attacker text is escaped, mentions are off. |
| `otlpSink({ url, headers, resource })` | OpenTelemetry log records over OTLP/HTTP JSON to `<url>/v1/logs` (an OTel Collector, Grafana, Honeycomb…). Blocks and errors are WARN, flags INFO; request fields map to semantic-convention attributes and the whole event sits in `pengesa.event`. |

Every sink but stdout queues and sends in the background, one batch at a
time. A slow or dead endpoint never adds time to a request. Past 1,000
queued events new ones are dropped and counted, and a failed batch is
reported, not retried: a retry loop is how a logging outage becomes a
memory leak.

A sink is any object with a `name` and `write(event)`; see `EventSink` in `pengesa`.

## Attack waves

A scanner tries hundreds of paths (`/.env`, `/.git/config`, `/wp-admin/`, …)
in a minute, and each one is a probe finding. When one address reaches 15
distinct probe paths within 60 seconds, the request that crosses the line
also carries a `wave.scan` finding (preview) naming the probe rules and the
paths. It is raised once per address per window, so a sink that only wants
the summary can filter on `wave.scan` and get one message per scan instead
of hundreds. The probe events themselves are still sent.

The count is kept in memory, per instance, for the 10,000 most recently seen
addresses. Two instances behind a load balancer each see half the scan.

To refuse an address for a while after its wave, set both:

```js
export default {
  waves: { block: '10m' },
  rules: { 'wave.scan': 'block' },
};
```

The refusal holds in this instance only and ends on restart; it is never
shared between instances.

## Dashboard

```sh
npx pengesa dashboard                     # reads .pengesa/events.jsonl
npx pengesa dashboard app.log             # or a saved stdout log
```

A local page on `http://127.0.0.1:4319`: counts, a timeline, top rules,
sources and paths, and each event with its value, its reason and an allow
entry to copy if it was a false positive. "Lines to fix" groups the events by
the [line that made the call](#the-line-that-made-the-call): hundreds of them
are often two lines, each with its count, its rules and its routes, and leads
to its events. Events of an older version name no line and are only counted. It follows the file live,
rotation included.

It listens on 127.0.0.1 only, answers only a loopback `Host` (so a web
page cannot reach it through DNS rebinding) and sends nothing anywhere.

To watch a remote server, send its events to your machine:

```sh
PENGESA_DASHBOARD_SECRET=... npx pengesa dashboard --ingest
```

and point a `webhookSink` at `http://<your machine>:4319/ingest` with the
same `secret`. Use a tunnel you control; the port is not meant to be
exposed to the internet.

## Routes

```sh
npx pengesa routes            # or --shapes, --json
```

While the app runs outside production and tests (or with
`PENGESA_STATUS_FILE` set), pengesa keeps an inventory of the routes it
served and writes it to the status file `doctor` reads. Per route (method,
and the path with numeric, UUID and hex id segments folded to `:id`): hits,
status classes, the hooks of the dangerous calls it reached (`pg`, `fs`,
`child_process`, …), the names of its query parameters and the key paths of
its JSON body with their JSON type. Values are never recorded.

```text
POST /users/:id  2 hits (2xx 1, 4xx 1)
  sinks:  pg
  query:  expand
  body:   name: string, tags[].id: number
```

Routes that reach a sink come first: they are the ones to watch before you
turn block mode on.

`npx pengesa routes --shapes` adds what each route ran and connected to:

```text
GET /api/search  12 hits (2xx 12)
  sinks:  pg, net.connect
  query:  q
  runs:   select id , name from products where name like ? limit ?
  hosts:  localhost:5432, search.internal:9200
```

A shape is the query with its data taken out ([`queryShape`](detectors.md)):
it is what `onlyQueries` takes, and the hosts are what `onlyHosts` takes. A
query that a rule reported is left out, and a host that a request value
names is shown as `(chosen by the request)`. A pooled connection counts for
the route that opened it. Only the traffic the app has served is there: use
every feature of a route before you copy its list. In production nothing of
this is kept unless `PENGESA_STATUS_FILE` is set. At most 50 shapes and 50
hosts per route are kept, and the list says when a query is missing.

`pengesa dashboard`, run in the app's folder, shows the
same list in a Routes panel. At most 500 routes and 50 names per route are
kept.

When the app has [detectors of its own](detectors.md), a panel above lists them:
whether each one reports or blocks now, how many events it wrote and when the
last one was, and which one was switched off because it failed.

## Report

```sh
npx pengesa report --since 7d --out pengesa-report.md
```

A Markdown summary: outcomes, lines to fix, top rules, client addresses and paths, the
latest blocks, and allow entries to copy. Every value from a request is
written as an inline code span it cannot leave, so a payload cannot
inject Markdown into the report.
