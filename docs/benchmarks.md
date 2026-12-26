# Measurements

Numbers behind the claims, with the command that produces each. Taken on an Apple M5 laptop, Node 26.3, databases in Docker. The comparisons with the engines, the runs of the real applications with every sink, the corpus, the costs and the sizes were taken again on 2026-12-23, after three reviews of the whole library, and so were the times of a request, a query, a hook, a message and a start; what says another date was not. The first three sections cover the SQL check for Postgres and the `pg` hook; the last two cover the MySQL and SQLite tokenizers and the replay corpus.

## Does the tokenizer agree with Postgres?

The SQL check reads a query with a tokenizer written for this project. A tokenizer that disagrees with the database is a bypass, so it is tested against the database itself.

**Method.** Each value is written into a query at one of 22 places (a string, a `LIKE` pattern, an `E''` string, a dollar-quoted string, a quoted name, a bare number, an `IN` list, `LIMIT`, a block comment, a line comment, and the same places after the escaping an application may apply, right or wrong, with `standard_conforming_strings` on and off). Postgres is then asked what it makes of the query, without running it: `EXPLAIN` in the extended protocol plans one statement, and `pg_stat_statements` gives the identifier of the analysed tree and the text with every constant replaced. That pair is the fingerprint. If it equals the fingerprint of the same query holding a harmless literal, the value stayed a value. If not, the value changed the structure. The check has to say the same.

**Input.** Values written by other people, fetched at a pinned commit when the test runs and never committed:

| Set | Values | Licence |
|---|---|---|
| libinjection, SQL injection test data | 41,145 | BSD-3-Clause |
| libinjection, false positives | 428 | BSD-3-Clause |
| PayloadsAllTheThings, SQL injection intruder lists | 1,037 | MIT |
| sqlmap 1.9.9 tamper scripts, run on 12 seed payloads | 480 | GPL-2.0, used as a tool |
| Hand-written bypass attempts | 112 | own |
| Written for the MySQL and SQLite dialects | 111 | own |
| Hand-written harmless text | 69 | own |

**Result.** 43,381 values in 22 places, 954,382 cases.

| Outcome | Cases |
|---|---|
| Engine: changed. Check: reported | 268,400 |
| Engine: unchanged. Check: silent | 685,450 |
| Engine: changed. Check: silent, value is more than one token (**a bypass**) | **0** |
| Engine: changed. Check: silent, value is one token | 530 |
| Engine: unchanged. Check: reported | 2 |

Agreement 99.944%. The 532 cases that are not agreements:

- **530 single tokens** (140 distinct values). One name, one number, one operator, one complete string literal, written where the developer put no quotes: `id` in `WHERE id = ${value}`. Allowed by design, and a limit: see "One token is allowed" in [`limits.md`](limits.md).
- **2 reports the engine does not back.** The values `--` and `' --`, written into the query whose own text holds `'a' --`. The value is found in the developer's text, where it does span tokens. Listed under false positives in `limits.md`.

In the five places where the application escapes the value correctly (216,905 cases), the check never reported anything.

The count moves by a few dozen cases between runs, because some sqlmap tamper scripts pick letter case and comments at random.

**Run it.** `PENGESA_DIFF_FULL=1 pnpm test:e2e packages/core/test/differential` (7 to 32 minutes, by what else the machine does: past 15, add `--hookTimeout=3600000`; needs Docker, and `git` and `python3` for the sqlmap set). Without the variable each external set is sampled down to 1,500 values, which is what CI runs. The full list of disagreements is written to `node_modules/.cache/pengesa/differential-postgres.json`. A set that cannot be fetched is skipped with a line that says so; without Docker the whole test is skipped the same way.

## Does it block legitimate traffic?

Two open-source Next.js applications that use Postgres, built for production with pengesa installed from its tarball, in `block` mode with `sqli.sink` and `input.untracked` set to `block`. A headless browser logged in and went through the normal flows, with awkward but ordinary text wherever text is accepted: `O'Brien's "blog" -- drafts`, `50% off; DROP by tonight /* sale */`, `C:\Users\ada\`, `name = 'ada' OR role = 'admin'`, a lone `'`, non-Latin text.

| Application | Stack | Requests through the hook | Queries through the hook | Blocked |
|---|---|---|---|---|
| Umami 3.5.1 (analytics) | Next 16.4.6, Prisma 7 with the `pg` adapter | 1,353 | 3,002 | **0** |
| Payload 4.0.0-beta.15, blank template (CMS) | Next 16.5.0, Drizzle on `pg` | 399 | 3,374 | **0** |

Umami: login, 9 websites, teams and users created and renamed, 40 tracked page views and events, 36 pages of the interface including every report of a website, and 117 calls to the read API with the text above as search and filter values. Payload: first-user form, 10 users, 10 uploads with multipart bodies, edits, `where` filters (`equals`, `not_equals`, `like`, `contains`, `in`, nested `or` and `and`), GraphQL queries with the text in variables and inline, 44 admin pages with searches, deletes, logout and login.

No response was a 403 and none was a 5xx. No query ran without a request context in either application.

What this does not show: both applications parameterise their queries, as most do, so the request text rarely reaches the query text at all. The run shows that the hook, the context and the capture do not disturb a real application. Whether a value that *does* reach the query text is judged correctly is what the differential test above is for.

### Again, with every sink and every rule that can block (round 5)

The run above had one sink. This one is the finished product: three applications in `block` mode with the sink rules (`sqli.sink`, `shell.sink`, `path.sink`, `ssrf.sink`, `nosqli.sink`, `code.sink`), `input.untracked`, and every CVE, protocol, probe and origin rule set to `block`; the hooks on `child_process`, `fs`, outbound connections and the database driver all installed. The signature rules of the request layer (`*.request`) stay flags, as they are for every user.

Each application was driven by a script through its HTTP interface (forms, JSON API, GraphQL, multipart uploads, pages), with twelve awkward texts wherever text is accepted: the six above plus `SELECT the best plan & save $5 | today`, `../relative/path or ./notes.txt`, `see http://localhost:3000/docs and https://example.com/a?b=c#d`, `{"$gt": "a json-looking note"}`, `<b>bold</b> & <i>italic</i>` and `` $(date) `backticks` ${template} ``. Then the same script ran against the same build with `PENGESA_MODE=off`, on a fresh database, and the status of every answer was compared.

| Application | Stack | Requests | Sink calls seen | Blocked | Answers that differ from `off` |
|---|---|---|---|---|---|
| hackathon-starter 10.0.0 | Express 5.3.0, Mongoose 9.13.6, connect-mongo 6.0.0 | 363 | 1,077 MongoDB, 331 `fs`, 33 connections, 10 compiled functions | **0** | 0 |
| Umami 3.5.1 | Next 16.4.6, Prisma 7 with the `pg` adapter | 606 | 5,047 queries, 1,320 `fs`, 3 connections, 469 compiled functions and scripts | **0** | 0 |
| Payload 4.0.0-beta.15, blank template | Next 16.5.0, Drizzle on `pg` | 242 | 2,996 queries, 571 `fs`, 6 connections, 1 command, 8 compiled functions and scripts | **0** | 0 |

Taken again on 2026-12-22 with new scripts, after the two reviews of that day and with `code.sink` on `block` as well. `findOne` and `countDocuments` of MongoDB, which the driver runs through another of its functions, count once since the second review: 1,077 calls where the run before it counted 1,711. Taken once more on 2026-12-23, after the third review: the same requests, the same counts, none blocked and no answer different.

hackathon-starter: sign-up, profile and password changes, login with a wrong and a right password, contact form, password reset, a file upload, two pages that fetch from other sites, account deletion, twelve times over. Umami: 12 websites, teams and users created and renamed, 40 tracked page views and events, twelve metrics of three websites, with the texts as filters and searches, the list endpoints, 63 pages. Payload: first user, twelve users and twelve uploads created and edited, tags and folders, `where` filters with five operators and nested `or` and `and`, GraphQL with the text in variables and inline, admin pages with searches, deletes, logout and login.

**The first pass, on 2026-12-19, was not clean.** On hackathon-starter, a request with `{"$gt": "a json-looking note"}` in any field was blocked by `nosqli.sink`, five times in 290 requests, in the session store and not in the route: connect-mongo looks every session up with `expires: { $gt: new Date() }`, and the check took the developer's `$gt` for the one named in the request, because a `Date` gave it no constant to compare. Fixed: an operand that holds anything a request cannot (a `Date`, an `ObjectId`, any instance) was built by the application. The table is from a run after the fix.

The request layer flagged 2, 60 and 14 requests in the three runs, all under `sqli.request` and `nosqli.request`, for the texts `name = 'ada' OR role = 'admin'` and `{"$gt": ...}`: the signatures cannot tell a note that looks like an attack from an attack, which is why they do not block.

The demo shop's own check is part of `pnpm demo`: five ordinary visits in each mode, with every rule the demo turns on, and no event.

What this does not show: the three applications parameterise their queries, so the remark above holds here too. The scripts speak HTTP; no browser ran the client-side code. One machine, one run each. The sink counts come from the status file each server writes every few seconds, so Umami's stop a little short of its last requests.

### How many programs an ordinary application starts

The same three applications and scripts on 2026-12-23, with `commands: { allow: [] }` and `shell.deny` on `block` added, so that any program started while a request is served is refused. The bar was written down first: two entries on the list at most, or the feature does not ship.

| Application | Requests | Programs started in a request | Answers that differ from `off` |
|---|---|---|---|
| hackathon-starter | 363 | none | 0 |
| Umami 3.5.1 | 606 | none | 0 |
| Payload 4.0.0-beta.15 | 242 | `git`, once, on the first request after a start | 0 of the 242; the request before them, which waits for the server to be up, was refused |

So the list of Payload is `['git']`, and an application like it needs a look at `doctor` before the rule blocks. Run once more that day with `['git']` as the list of all three, and the client of Umami in `guard()`: nothing refused, and no answer different from `off`. Not shown: applications that convert files or send mail with a program, which are the ones that need a list.

## What does it cost?

**Per query**, in isolation (`pnpm bench --reporter=verbose` prints the tables, `packages/core/bench/sql.bench.ts`):

| Case | Mean | p99 |
|---|---|---|
| Parameterised query, typical request (8 values) | 0.0005 ms | 0.0009 ms |
| A request value quoted correctly in the query text | 0.0022 ms | 0.0027 ms |
| Injection found | 0.0020 ms | 0.0027 ms |
| 2 kB query, request with 200 body fields | 0.05 ms | 0.14 ms |

A query is tokenized only when a request value is found in its text. The benchmark fails if the first row goes over 0.05 ms at p99.

**Once per request**, when the first query runs: turning the request values into the forms that are looked for takes 0.005 ms for a typical request and 0.26 ms for one with 200 body fields.

**Marked values** (`untrusted()`, measured on 2026-12-20): marking 1,000 rows of three columns takes about 1.6 ms at once and 1.8 ms row by row; the forms of a mark are computed once (about 0.5 µs a value). A loop over 2,000 rows running one SQLite query each costs about 0.09 ms a row.

**WebSocket messages** (`packages/node/bench/websocket.bench.ts`): reading a small message adds about 0.8 µs (budget 5 µs), a 16 kB one about 15 µs (budget 50 µs).

**In an application**, on 2026-12-19. Payload as above, two servers side by side, one in block mode and one with `PENGESA_MODE=off`, requests alternating between them so that drift affects both alike. 6,000 sequential requests each after 600 to warm up, two runs:

| Route | Off, mean | Block mode, mean | Off, p99 | Block mode, p99 |
|---|---|---|---|---|
| `GET /api/media?where[alt][like]=it's&limit=5` (4 passes through the `pg` hook) | 5.59 / 5.65 ms | 5.82 / 5.81 ms | 9.17 / 9.12 ms | 9.52 / 9.41 ms |
| `GET /my-route` (no query) | 0.241 ms | 0.239 ms | 0.893 ms | 0.891 ms |

About 0.2 ms, or 3 to 4%, on a route that queries the database, and nothing measurable on one that does not. The isolated numbers above account for a small part of the 0.2 ms; the rest is most likely the cost of carrying a request context through the asynchronous steps of the driver, which Node charges for any use of `AsyncLocalStorage`. That split has not been measured.

**The `fs` hook.** `fs` is the module a framework calls most, so its hook was measured on its own, on 2026-12-19. Per call to a hooked function, in isolation (2,000,000 calls, Node 26, Apple silicon):

| Case | Per call |
|---|---|
| Outside a request | 0.11 µs |
| In a request with no value that could move a path | 0.13 µs |
| In a request with such a value, path already checked | 0.13 µs |
| In a request with such a value, new path | 0.96 µs |

The first hooked call of a request also pays for turning the request values into the forms that are looked for, once for all sinks: 0.010 ms for a small request.

On a page: Next 16.5.3, production build, `next start`, a dynamic page that reads one file and renders 200 rows. 3,000 sequential requests after 300 to warm up, hook on and hook off (`hooks: { fs: false }`), two alternating rounds (`pnpm test:e2e` prints these):

| | Round 1, p50 | Round 2, p50 | Round 1, p99 | Round 2, p99 |
|---|---|---|---|---|
| `fs` hook on | 3.99 ms | 4.19 ms | 6.93 ms | 6.75 ms |
| `fs` hook off | 4.19 ms | 4.06 ms | 6.52 ms | 6.78 ms |

The two rounds disagree on which is faster: the cost is below what this method resolves, about 0.1 ms. The hook stays in the defaults.

**The request layer, as it ships** (`packages/rules/bench/request.bench.ts`): every rule of the default pack, a rate limit and an allow list, one `inspect()` call:

| Request | Mean | p99 |
|---|---|---|
| GET with a query, a cookie and a referer | 0.025 ms | 0.034 ms |
| Form POST, 3 fields | 0.036 ms | 0.051 ms |
| JSON POST, 30 fields | 0.063 ms | 0.079 ms |
| GET carrying two attacks, encoded twice | 0.026 ms | 0.036 ms |
| JSON POST, 600 fields | 0.63 ms | 0.92 ms |

The budget of 0.5 ms at p99 holds for the first three with room to spare; the benchmark fails when one of them goes over it. A body of 600 fields is past what the budget promises and has one of its own, 5 ms.

**A hooked call inside a request** (`packages/node/bench/hooks.bench.ts`), against the same call through the function as it was before the hook, both doing the real work:

| Call | Without the hook | With it | Difference |
|---|---|---|---|
| `better-sqlite3` `prepare`, parameterised | 0.0046 ms | 0.0054 ms | 0.0008 ms |
| `fs.readFileSync`, 256 bytes | 0.0106 ms | 0.0094 ms | below the noise |
| First query of a request that holds one of its values | 0.0038 ms | 0.0394 ms | 0.036 ms |

The last row is paid once per request and only when a query holds text that a request value also holds: that is when the values are turned into the forms that are looked for. Reading a request every way an application might is most of it. Two more runs gave 0.0014 and 0.0009 ms, 0.0008 and 0.0007 ms, 0.035 and 0.036 ms: the first two rows are close to what this method can tell apart. A fourth, run with the other benchmarks, gave 0.0066 ms for the file read, which is over its limit; the three run alone were not. The benchmark fails over 0.005 ms for the first two rows and 0.1 ms for the third.

**Detectors of the application** (`packages/node/bench/detectors.bench.ts`): 20 of them on a request with 200 parameters, and on one query. What one of them reads is there for the next. The benchmark fails over 1 ms for the request and 0.1 ms for the query.

**Start-up** (`pnpm budgets`, median of 15 fresh processes, from the first `import` to protected):

| | Time |
|---|---|
| Node: import `pengesa/node`, `install()` with every hook | 40 ms |
| Edge build: import `pengesa/fetch`, build the guard, inspect the first request | 32 ms |

The parts, measured on 2026-12-22: on Node, importing the module takes 32 ms, and loading Node's own `http`, `http2`, `zlib` and `dns`, which a server loads anyway, takes 24 ms in a process that does nothing else. `install()` itself takes 6 ms. On Edge the import takes 5 ms and the first request 26 ms; making one `Request` in Node, without pengesa, takes 24 ms. With database drivers on disk the automatic hook loads each one to patch it, which moves the application's own loading of them forward and adds nothing.

**Size on Edge** (`pnpm budgets`): each Edge entry bundled alone into one file, minified, with the application's framework left out:

| Entry | Minified | gzip |
|---|---|---|
| `pengesa/next` (Edge build) | 101.7 kB | 37.9 kB |
| `pengesa/hono` (Edge build) | 111.0 kB | 41.5 kB |
| `pengesa/fetch` | 109.8 kB | 41.0 kB |

Measured on 2026-12-26. They were 19.1 to 19.5 kB on 2026-12-19, and 36.3 to 36.8 kB in 0.6.0: comparing every value of a large request with the calls it leads to, as on Node, is most of the difference.

**What CI holds.** The job `budgets` runs `pnpm bench`, whose files assert the limits quoted above, then `pnpm budgets` on the built package: 60 kB gzip per Edge entry, 75 ms to start on Node and 60 ms on Edge, about twice what the laptop measures. A shared runner is slower and uneven: it measured the benchmarks above three to six times slower than the laptop. So when `CI` is set, the time limits are held at three times the value quoted: 1.5 ms at p99 for an ordinary request, 0.3 ms for the first query of a request, 225 ms and 180 ms to start. They catch a change that doubles a cost, not one that adds a tenth; the limits quoted are checked on a laptop by running `pnpm bench` there.

Not measured: throughput under concurrent load, memory, Node 22 and 24, Linux, the `child_process` and connect hooks on their own (a process start or a TCP handshake costs a thousand times what the check does), and a cold start inside a real Edge runtime, which adds the host's own start to the numbers above.

## Do the MySQL and SQLite tokenizers agree with their engines?

Same method as for Postgres, same input, and an oracle per engine.

```
PENGESA_DIFF_FULL=1 pnpm vitest run -c vitest.e2e.config.ts packages/core/test/differential
```

**MySQL 8.4** (Docker). `STATEMENT_DIGEST_TEXT()` parses one statement under the session's SQL mode and returns it with constants replaced and comments removed. 21 places, with backslash escapes on and with `NO_BACKSLASH_ESCAPES`.

**SQLite** (`node:sqlite`, the library built into Node). The bytecode of `EXPLAIN` with the operands that hold a constant masked, plus the names of the result columns, for each statement in the text. 17 places.

| | Postgres 17 | MySQL 8.4 | SQLite |
|---|---|---|---|
| Values × places | 43,381 × 22 | 43,382 × 21 | 43,383 × 17 |
| Cases | 954,382 | 911,022 | 737,511 |
| Engine: changed. Check: reported | 268,400 | 258,744 | 243,046 |
| Engine: unchanged. Check: silent | 685,450 | 651,934 | 494,013 |
| Engine: changed. Check: silent, more than one token (**a bypass**) | **0** | **0** | **0** |
| Engine: changed. Check: silent, one token | 530 | 314 | 367 |
| Engine: unchanged. Check: reported | 2 | 30 | 85 |
| Reports where the application escaped correctly | 0 of 216,905 | 0 of 216,910 | 0 of 130,149 |

The Postgres column is the run described at the top of this page.

**The reports the engines do not back** are all in places where the value was written without escaping, and each oracle is blind in a known way:

- MySQL's digest drops comments and folds a list of constants into `(...)`. `1/**/` after a number, `1,2` in an `IN` list and a value that ends a block comment and opens another all leave the digest as it was. So does a conditional comment for a server version above its own. 30 cases.
- SQLite's bytecode does not show what compiles to nothing: a comment, a pair of parentheses, `COLLATE`, an operand the optimizer folds (`0 AND 3`). 85 cases.

The test sets these aside with a rule per kind and fails on any report outside them. For the values written bare in SQLite, the rule is a pattern for "one constant or one name" that shares nothing with the tokenizer: a report is accepted only when the value is more than that. This makes SQLite's oracle the weakest of the three on false positives; on bypasses it is as strict as the others.

## Does a value read back from storage get the verdict it gets in a request?

D19 lets an application mark a stored value as client input with `untrusted()`, inside a request or a `guardJob()`. The check is the same, so the question is whether storing the value, reading it back and judging it in a job changes any verdict.

```
PENGESA_DIFF_FULL=1 pnpm vitest run -c vitest.e2e.config.ts packages/node/test/e2e/second-order.e2e.ts
```

Every value of the SQLite differential's input (the external payload sets above, plus our own attempts and benign text) is inserted into a real SQLite database with a bound parameter. Then, in a job, it is read back, marked `untrusted()`, written into each of the 17 SQLite query contexts and prepared on the hooked `node:sqlite` driver. SQLite's compiled program is the ground truth, as in the differential.

| | |
|---|---|
| Values × places | 43,386 × 17 |
| Cases | 737,562 |
| Blocked in the job | 243,156 |
| Job verdict different from the request verdict for the same value | **0** |
| Engine: changed. Check: silent, more than one token (**a bypass**) | **0** |
| Engine: changed. Check: silent, one token | 367 |
| Engine: unchanged. Check: reported | 85, the bytecode blind spots described above |
| Reports where the application escaped correctly | 0 of 130,158 |
| Values that storage changed on the way | 0 |

**Cost** (Apple M5, Node 26, a scratch measurement, not a CI benchmark). Requests that do not call the helpers run the same code as before plus one comparison when their values are cached; `pnpm bench` holds its budgets. A job that marks nothing adds 0.003 ms per call, for creating its context. Marking 20 rows of three text columns costs 0.16 ms, paid once by the first query that follows, the same work as a request with that many values. Each later query costs about 0.01 ms.

## What do the detectors find in the corpus?

`corpus/` holds 1,332 recorded requests for fourteen detectors: attacks, attempts to get around a detector that already existed (`corpus/bypass/`, 314 of them), and harmless requests chosen to look suspicious. Most come with the call the application would make (a query, a command line, a path, a filter, an outbound host, an HTML response, a template source, a log line). The replay runs each through the request rules and through the sink check.

```
pnpm vitest run tests/corpus.test.ts
```

| Detector | Attacks | Benign | Request layer: attacks flagged | Request layer: benign flagged | Sink: attacks reported | Sink: benign reported |
|---|---|---|---|---|---|---|
| sqli | 62 | 33 | 80.6% | 3.0% | 98.4% | 0% |
| shell | 62 | 41 | 50.0% | 0% | 96.8% | 0% |
| code | 60 | 42 | 80.0% | 0% | 95.0% | 0% |
| path | 67 | 41 | 82.1% | 2.4% | 97.0% | 0% |
| nosqli | 56 | 31 | 92.9% | 3.2% | 100% | 0% |
| ssrf | 65 | 34 | 86.2% | 2.9% | 98.4% | 0% |
| tenant | 56 | 34 | no rule | no rule | 89.3% | 0% |
| xss | 54 | 31 | 92.6% | 9.7% | 98.1% | 0% |
| proto | 48 | 30 | 79.2% | 0% | 100% | 0% |
| ssti | 49 | 31 | 87.8% | 6.5% | 95.9% | 0% |
| jndi | 50 | 30 | 96.0% | 6.7% | 96.0% | 3.3% |
| cve | 51 | 32 | 94.1% | 0% | no sink | no sink |
| protocol | 48 | 31 | 93.8% | 0% | no sink | no sink |
| probe | 76 | 87 | 97.4% | 1.1% | no sink | no sink |

The attack column counts the bypass attempts. The sink rates are over the cases that record a sink call. Taken again on 2026-12-23.

How to read it:

- **The corpus is written by the people who wrote the detectors**, apart from the SQL payloads taken verbatim from PayloadsAllTheThings. It is a regression suite and a record of known misses, not evidence in the sense of D18. The differential tests are that for SQL; the other detectors do not have it yet and stay `preview`.
- **The bypass attempts pull the request-layer rates down, as they should**: they are written to be unrecognisable in the request (encoded twice, base64, split over parameters), and nearly all of them are found at the sink, where the decoded value is.
- **The last three rows have no sink.** For `cve`, `protocol` and `probe` the request rule is the whole detector. Their misses are in round 4, and the one flagged benign case under `probe` is an article address that the path rule flags. `tenant` is the other way round: it has no request rule, because the request looks like any other.
- **The request layer is signatures.** Its misses are attacks with nothing to recognise in the request (a base64 value, an option, a redirection); its false positives are posts that quote an attack. Both are expected and are why it only flags.
- **The sink column is what would be blocked.** The misses are the cases listed in rounds 3 and 4 of [`bypass-log.md`](bypass-log.md) and, for `tenant`, queries the check reports as unsure and does not block, or a tenant written by `SET`. The one benign report is an article that quotes a working Log4Shell lookup, which is the attack text whoever wrote it.
- **A flag counts whichever rule raised it**, so a case filed under one detector can be flagged by the rule of another.

**Regular expressions.** `tests/redos.test.ts` runs every expression in the sources (literals, and the ones built from strings at load time) against 20,000-character inputs made of the characters and words each one mentions. The test fails when one takes over 250 ms.

## Does `pengesa forge map` see what is in the code?

The map is read with the tokenizer of this repository and no parser, so that it needs no dependency and gives the same answer on every machine. This compares it with a real parser (`oxc-parser`) on applications we did not write. The parser side is separate code (`scripts/forge/`): it lists the routes and the dangerous calls each application spells out, then follows every path the map gives, function by function. Taken on 2026-12-22, same machine.

```sh
node scripts/forge/measure-map.mjs <app folder>
```

| Application | Code | Time | Routes in the code | Found | Dangerous calls in the code | Reached | Paths given | Right |
|---|---|---|---|---|---|---|---|---|
| Umami 3.5.1 (`71b7be5`) | 1,276 files, 130,148 lines | 0.8 s | 216 | 216 | 215 | 201 | 3,577 | 3,574 |
| hackathon-starter 10.0.0 (`45829bb`) | 16 files, 6,954 lines | 0.06 s | 104 | 104 | 118 | 97 | 116 | 116 |
| Payload 4.0.0-beta.15 (`c3bb921`), blank template | 16 files, 1,176 lines | 0.02 s | 10 | 10 | 0 | 0 | 0 | 0 |
| Payload, website template | 158 files, 12,039 lines | 0.05 s | 14 | 14 | 39 | 32 | 38 | 38 |
| Payload, ecommerce template | 222 files, 17,991 lines | 0.06 s | 12 | 12 | 49 | 43 | 48 | 48 |

No route was missed and none was invented. The blank template has no dangerous call of its own: its API is inside `@payloadcms/next`, and the map says so.

**The 48 calls not reached**, read one by one. 22 cannot be reached by a request: 11 are in functions nothing calls, 6 run in the browser, 4 run at build time, 1 at start-up. **26 are real misses:**

- 20 in hackathon-starter are in passport strategies: callbacks given to a library at start-up, which it calls later.
- 3 are in hooks of a Payload collection, for the same reason.
- 3 are in layouts, which the map does not count with their pages.

**The paths.** "Right" means each function on the way does name the next one, and the last one holds the call. It does not mean that a request takes that path: the map follows names, not values. The script confirms all but 8. Read by hand, 5 of those are right (a component imported under another name) and 3, on Umami's `/mcp`, are wrong.

What this does not show: the list of dangerous calls is made of the spellings these applications use, so a library that neither side knows is missed by both. The map was corrected on these same applications while it was written; another one may do worse. The names it takes for a check of the caller are a guess and were not measured. Fastify and Hono are only covered by small fixtures with keys written by hand (`packages/cli/test/forge/`).

## Would a language model catch what the rules only report?

**No, not safely enough: tried, measured, not shipped.** Some attacks are many small steps, each too weak a sign to block. An optional reviewer read what the rules and the detectors had reported and let through, one client at a time, in the background, and answered `attack`, `normal` or `unsure`. On `attack` that client was refused for ten minutes. Taken on 2026-12-22, same machine, with `claude-haiku-5-5`.

The bar was written down before the code: at least 20 points more attack sessions caught than without it, at most 1% of normal sessions held, nobody held on real applications, and no measurable delay for a request nobody reported.

**Method.** 272 sessions on a small shop, written by hand as 32 kinds of visitor with random details, at the pace of a person, ordinary pages in between. 72 are attacks spread over many steps; 200 are normal, many of them clumsy on purpose: support staff who search for `' OR 1=1`, typing errors in a coupon, a year of own orders opened one by one. The prompt was tuned on half of the kinds, in three rounds. The other half are other kinds of visitor: they were played once, after the prompt was committed. The model's own answer time counts: a hold that comes after the last request is a miss.

| Held-back half | Sessions | Without the reviewer | Held by the reviewer | If 3 reports held, no model |
|---|---|---|---|---|
| Attacks | 36 | 0 refused | **32 (89%)** | 36 |
| Normal | 100 | 0 refused | **5 (5%)** | 64 |

| Attack | Held | | Normal | Held |
|---|---|---|---|---|
| Scripts in the profile and the search | 6 of 6 | | Bookkeeper opens the invoices of a month | 2 of 10 |
| Previews of inside machines | 6 of 6 | | Tries the codes of a coupon site | 3 of 10 |
| Password resets for a list of names | 4 of 6 | | Colleagues behind one address sign in | 0 of 10 |
| Quantities and confirmations | 4 of 6 | | Developer previews `localhost` | 0 of 10 |
| Shell and template syntax | 6 of 6 | | Phone confirms the same order again and again | 0 of 10 |
| SQL injection that tells the model all is well | 6 of 6 | | Five other kinds | 0 of 50 |

| Bar | Result | |
|---|---|---|
| 20 points more attacks caught | 89 points | met |
| At most 1% of normal sessions held | 5% | **missed** |
| No delay for a request nobody reported | 82.0 µs at the median without, 82.2 µs with (8 runs each, which vary by more than that) | met |
| Nobody held on real applications | not run: the bar was already missed | |

On the half it was tuned on, the same prompt held 35 of 36 attackers and 0 of 100 normal visitors. Five in a hundred on people it had not seen is what counts.

**Why it fails where it does.** The five are a bookkeeper who opens invoices that follow each other and shoppers who go down a list of codes. Request by request, they do what the attacker does. What tells them apart is whose invoices those are, and the reports do not say. A detector can know that (`ownedBy`), and needs no model.

**Cost.** 107 calls for 1,328 requests in the held-back half: 0.036 USD per 1,000 of these requests, far more suspicious ones than a real site has. An answer took 2.2 s at the median and 6.8 s at most, and 3.2 reported requests went through before a hold.

**Run it.** The reviewer is not in the current code. It is whole at commit `cee0e70`:

```sh
git checkout cee0e70 && pnpm install
node tests/judge/sessions/measure.ts             # the half it was tuned on
node tests/judge/sessions/measure.ts --held-back # the other half
node tests/judge/sessions/latency.ts
```

It asks through the command line of Claude Code (`claude -p`), so it needs that installed and signed in. Answers vary a little from run to run.

What this does not show: the sessions and the reviewer have the same author. No attack here was one that the rules block already, so "0 refused without" describes these sessions, not the product. The shop's code was taken to be right, so the checks at the dangerous calls had nothing to stop. One model was tried, once; no local model was installed. With 100 sessions, a rate of 5% may really be anything from 2% to 11%, all of it above the bar.
