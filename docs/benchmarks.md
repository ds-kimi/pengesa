# Measurements

Numbers behind the claims, with the command that produces each. All of them were taken on 2026-12-19 on an Apple M5 laptop, Node 26.3, Postgres 17 in Docker. They cover what exists today: the SQL check for Postgres and the `pg` hook.

## Does the tokenizer agree with Postgres?

The SQL check reads a query with a tokenizer written for this project. A tokenizer that disagrees with the database is a bypass, so it is tested against the database itself.

**Method.** Each value is written into a query at one of 21 places (a string, a `LIKE` pattern, an `E''` string, a dollar-quoted string, a quoted name, a bare number, an `IN` list, `LIMIT`, a block comment, a line comment, and the same places after the escaping an application may apply, right or wrong, with `standard_conforming_strings` on and off). Postgres is then asked what it makes of the query, without running it: `EXPLAIN` in the extended protocol plans one statement, and `pg_stat_statements` gives the identifier of the analysed tree and the text with every constant replaced. That pair is the fingerprint. If it equals the fingerprint of the same query holding a harmless literal, the value stayed a value. If not, the value changed the structure. The check has to say the same.

**Input.** Values written by other people, fetched at a pinned commit when the test runs and never committed:

| Set | Values | Licence |
|---|---|---|
| libinjection, SQL injection test data | 41,145 | BSD-3-Clause |
| libinjection, false positives | 428 | BSD-3-Clause |
| PayloadsAllTheThings, SQL injection intruder lists | 1,037 | MIT |
| sqlmap 1.9.9 tamper scripts, run on 12 seed payloads | 480 | GPL-2.0, used as a tool |
| Hand-written bypass attempts | 112 | own |
| Hand-written harmless text | 69 | own |

**Result.** 43,271 values in 21 places, 908,691 cases.

| Outcome | Cases |
|---|---|
| Engine: changed. Check: reported | 267,867 |
| Engine: unchanged. Check: silent | 640,367 |
| Engine: changed. Check: silent, value is more than one token (**a bypass**) | **0** |
| Engine: changed. Check: silent, value is one token | 455 |
| Engine: unchanged. Check: reported | 2 |

Agreement 99.950%. The 457 cases that are not agreements:

- **455 single tokens** (125 distinct values). One name, one number, one operator, one complete string literal, written where the developer put no quotes: `id` in `WHERE id = ${value}`. Allowed by design, and a limit: see "One token is allowed" in [`limits.md`](limits.md).
- **2 reports the engine does not back.** The values `--` and `' --`, written into the query whose own text holds `'a' --`. The value is found in the developer's text, where it does span tokens. Listed under false positives in `limits.md`.

In the four places where the application escapes the value correctly (173,084 cases), the check never reported anything.

The count moves by a few dozen cases between runs, because some sqlmap tamper scripts pick letter case and comments at random.

**Run it.** `PENGESA_DIFF_FULL=1 pnpm test:e2e packages/core/test/differential` (about 7 minutes; needs Docker, and `git` and `python3` for the sqlmap set). Without the variable each external set is sampled down to 1,500 values, which is what CI runs. The full list of disagreements is written to `node_modules/.cache/pengesa/differential-postgres.json`. A set that cannot be fetched is skipped with a line that says so; without Docker the whole test is skipped the same way.

## Does it block legitimate traffic?

Two open-source Next.js applications that use Postgres, built for production with pengesa installed from its tarball, in `block` mode with `sqli.sink` and `input.untracked` set to `block`. A headless browser logged in and went through the normal flows, with awkward but ordinary text wherever text is accepted: `O'Brien's "blog" -- drafts`, `50% off; DROP by tonight /* sale */`, `C:\Users\ada\`, `name = 'ada' OR role = 'admin'`, a lone `'`, non-Latin text.

| Application | Stack | Requests through the hook | Queries through the hook | Blocked |
|---|---|---|---|---|
| Umami 3.5.1 (analytics) | Next 16.4.6, Prisma 7 with the `pg` adapter | 1,353 | 3,002 | **0** |
| Payload 4.0.0-beta.15, blank template (CMS) | Next 16.5.0, Drizzle on `pg` | 399 | 3,374 | **0** |

Umami: login, 9 websites, teams and users created and renamed, 40 tracked page views and events, 36 pages of the interface including every report of a website, and 117 calls to the read API with the text above as search and filter values. Payload: first-user form, 10 users, 10 uploads with multipart bodies, edits, `where` filters (`equals`, `not_equals`, `like`, `contains`, `in`, nested `or` and `and`), GraphQL queries with the text in variables and inline, 44 admin pages with searches, deletes, logout and login.

No response was a 403 and none was a 5xx. No query ran without a request context in either application.

What this does not show: both applications parameterise their queries, as most do, so the request text rarely reaches the query text at all. The run shows that the hook, the context and the capture do not disturb a real application. Whether a value that *does* reach the query text is judged correctly is what the differential test above is for.

## What does it cost?

**Per query**, in isolation (`pnpm bench`, `packages/core/bench/sql.bench.ts`):

| Case | Mean | p99 |
|---|---|---|
| Parameterised query, typical request (8 values) | 0.0007 ms | 0.0009 ms |
| A request value quoted correctly in the query text | 0.0046 ms | 0.0092 ms |
| Injection found | 0.0044 ms | 0.0064 ms |
| 2 kB query, request with 200 body fields | 0.14 ms | 0.16 ms |

A query is tokenized only when a request value is found in its text. The benchmark fails if the first row goes over 0.05 ms at p99.

**Once per request**, when the first query runs: turning the request values into the forms that are looked for takes 0.013 ms for a typical request and 0.20 ms for one with 200 body fields.

**In an application.** Payload as above, two servers side by side, one in block mode and one with `PENGESA_MODE=off`, requests alternating between them so that drift affects both alike. 6,000 sequential requests each after 600 to warm up, two runs:

| Route | Off, mean | Block mode, mean | Off, p99 | Block mode, p99 |
|---|---|---|---|---|
| `GET /api/media?where[alt][like]=it's&limit=5` (4 passes through the `pg` hook) | 5.59 / 5.65 ms | 5.82 / 5.81 ms | 9.17 / 9.12 ms | 9.52 / 9.41 ms |
| `GET /my-route` (no query) | 0.241 ms | 0.239 ms | 0.893 ms | 0.891 ms |

About 0.2 ms, or 3 to 4%, on a route that queries the database, and nothing measurable on one that does not. The isolated numbers above account for a small part of the 0.2 ms; the rest is most likely the cost of carrying a request context through the asynchronous steps of the driver, which Node charges for any use of `AsyncLocalStorage`. That split has not been measured.

Not measured yet: throughput under concurrent load, memory, cold start, Node 22 and 24, Linux.
