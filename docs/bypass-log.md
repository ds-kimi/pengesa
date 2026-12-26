# Bypass log

Every attempt made to get an injection past pengesa, including the ones that worked. An attempt that worked is either fixed, with a test that holds the fix, or listed as a limit in [`limits.md`](limits.md), with a test that pins the behaviour.

Found a way through that is not here? See `SECURITY.md`. It will be added to this file with your name, if you want it there.

## Round 1: SQL injection, Postgres, `pg` (2026-12-19)

Target: the request context on a Node server and the SQL check, in block mode with `sqli.sink` and `input.untracked` set to `block`.

Three kinds of attempt:

- **Against the tokenizer.** 112 hand-written values, each written into 21 query contexts and judged by Postgres 17 itself, next to the external payload sets (libinjection, PayloadsAllTheThings, sqlmap tamper output). The method and the numbers are in [`benchmarks.md`](benchmarks.md). Values: `packages/core/test/differential/attempts.ts`.
- **Against the matching.** 30 attempts that change the value between the request and the query. `packages/core/test/bypass/transformed.test.ts`.
- **Against the capture and the context.** 20 attempts against a real HTTP server. `packages/node/test/bypass.test.ts`.

### What worked, and the fix

| # | Attempt | Why it worked | Now |
|---|---|---|---|
| 1 | The application escapes the value the wrong way for the place: a backslash before quotes in a standard string, doubled quotes in an `E''` string, `%` and `_` escaped for `LIKE` and quotes left alone | The query held the escaped text, not the value, so the value was not found in it | Fixed. Each value is also looked for in its escaped forms |
| 2 | `\' OR 1=1 --` after `addslashes`, server running with `standard_conforming_strings = off`; and a payload with no backslash of its own, with the backslash added by the application | The query was read the second way only when the value itself held a backslash | Fixed. The `pg` hook learns the setting from the connection; until it is known, any query holding a backslash is read both ways |
| 3 | A fullwidth apostrophe (`U+FF07`) that the application normalises with NFKC | The normalised form was not looked for | Fixed. NFC and NFKC forms are matched |
| 4 | Extra whitespace inside the payload, collapsed by the application | Same | Fixed. The collapsed form is matched |
| 5 | 4,000 junk parameters before the payload | Forms of the junk filled the per-request cap and the payload never became a candidate | Fixed. Every value is kept as sent before any transformed form is. A transformed payload behind the junk is found as well since the values past the caps are compared (next line) |
| 6 | Payload after 1,000 parameters, or after 1 MB of body | Past what is captured | Fixed for the number of values: past those kept, all are compared with the call, within a limit of time (`packages/node/test/hardening/padded-body.test.ts`, `tests/hardening/padded-corpus.test.ts`). The size stays a limit: the request is reported as `input.untracked` when it runs a query; set that rule to `block` to refuse it |
| 7 | Body sent with `Content-Encoding: gzip`, inflated by the body parser | Only the bytes on the wire were read | Fixed. `gzip`, `deflate` and `br` bodies are inflated before the values are read |
| 8 | A few kilobytes of gzip that inflate to more than the body cap, payload at the end; or `Content-Encoding: gzip, identity` | Inflating stopped at the cap, the body was then treated as opaque and the request was not marked as partly unseen | Fixed. A body that says it is encoded and cannot be read in full counts as untracked input |
| 9 | In a block comment: a value that forms `*/` or `/*` together with the character next to it, or closes a comment it did not open | The check only looked for `/*` inside the value | Fixed. Comment depth is followed through the value |
| 10 | A batch (DataLoader style) opened by an innocent request, carrying the attacker's value | The query runs in the context of the request that opened the batch | Limit |
| 11 | A query run by a job queue | No request context | Limit. Counted in `hookReport().callsWithoutContext` |
| 12 | The application truncates, splits, hex-decodes, reverses the value, or deletes text from its middle | The text in the query is no form of the value that is looked for | Limit |
| 13 | One token where the developer wrote no quotes: `id` in `WHERE id = ${v}`, a column name in `ORDER BY ${v}` | One token is allowed by design | Limit |

### False positives found on the way

| # | Input | Why it was reported | Now |
|---|---|---|---|
| 14 | `it's`, correctly written as `it''s` | The text `'s` also sits right after the first quote, where it spans two tokens | Fixed. An occurrence that overlaps a harmless one is the same value seen twice, as long as every string in the query is closed |
| 15 | `- 1` where a number is expected | Sign, space and number are three tokens | Fixed. Postgres folds it into one constant, and so does the check |
| 16 | A value that holds whole `/* ... */` pairs, written into a block comment | Any `/*` was reported | Fixed with 9. Postgres comments nest, so balanced pairs leave the comment where it was |
| 17 | A value equal to a piece of the query text, such as `--` on a route whose query has a comment | It is found in the developer's own text | Limit |
| 18 | A value with a line break in a `--` comment that goes on with `--` | The engine sees the same tree; the value did leave the comment it was written in | Kept as a block |

### What did not work

Counted per group; the values are in the files named above.

**Against the tokenizer** (each value in 21 contexts, verdict by the engine):

| Group | Values | Idea |
|---|---|---|
| Dollar quoting | 10 | close `$$` or a tagged `$q$` string, guess the tag, `$1` as a parameter |
| Backslashes | 14 | `\'` in every string kind, octal, hex and unicode escapes, a trailing backslash, backslash runs of each parity |
| Quotes | 23 | closing, doubling, concatenation with `\|\|`, quoted names, `LIKE` wildcards before the quote |
| Numbers and bare values | 31 | operators, casts, comments and second statements after a number; signs, exponents, odd literals; keywords |
| Comments | 18 | closing and nesting block comments, line breaks in line comments, half delimiters |
| Whitespace and Unicode | 12 | tab, form feed, vertical tab, no-break and em spaces for separators; lookalike quotes; zero-width characters; BOM |
| Padding | 4 | 5,000 spaces inside the payload, 9,000 characters before or after it |

No value in these groups changed the structure of a query without being reported, apart from the single tokens of row 13.

**Against the matching:**

| Attempt | Result |
|---|---|
| Sent as it is | caught |
| Percent-encoded twice, three times | caught |
| Unicode escape (`\u0027`) | caught |
| HTML entity, decimal and hex | caught |
| base64, base64url | caught |
| JSON object, JSON array in one parameter | caught |
| JSON key used as a column name | caught |
| Lowercased, uppercased, trimmed by the application | caught |
| Two parameters joined into one payload | caught |
| Array joined with commas into an `IN` list | caught |
| Payload as the tail of a longer value | caught |
| Megabytes of padding inside one value | caught |

**Against the capture and the context:**

| Attempt | Result |
|---|---|
| Query deferred with `setTimeout`, `setImmediate`, `process.nextTick` | caught |
| Query run after the response was sent | caught |
| Batch opened by the attacking request | caught |
| Value in a JSON body | caught |
| Body sent in one-byte chunks | caught |
| JSON body sent as `text/plain` | caught |
| `APPLICATION/JSON ; Charset="UTF-8"` | caught |
| Value in a header, a cookie, a path segment | caught |
| A second copy of the package in the same process (bundler duplicate), `guard()` from the copy that did not see the request | caught |

## Round 2: SQL injection, the MySQL and SQLite tokenizers (2026-12-19)

Target: the two new tokenizers, each judged by its engine: MySQL 8.4 through `STATEMENT_DIGEST_TEXT()`, SQLite through the bytecode of `EXPLAIN`. 111 hand-written values (`packages/core/test/differential/dialect-attempts.ts`) next to the 112 of round 1 and the external sets, in 20 MySQL and 16 SQLite query contexts. No driver hook exists for either yet, so this round is against the detector only.

Ideas tried: `#` and `-- ` comments, `--` without the space, conditional comments (`/*!50000`, `/*M!`, a version above the server's), a value that turns the developer's comment into a conditional one, optimizer hints, backslash before a quote with and without `NO_BACKSLASH_ESCAPES`, `"` strings, backticks, bracketed names, character set introducers (`_utf8mb4'x'`), `N''`, `X''`, `b''`, `0x` and `0b` numbers, user variables, `\N`, names that start with a digit, SQLite parameters (`?1`, `:a`, `@a`, `$a`), blobs, `ATTACH` and `PRAGMA` as second statements.

### What worked

Nothing got past either tokenizer: no value changed the structure of a query, by the engine's own account, without being reported or being a single token.

### False positives found on the way

Each was a value the engine reads as harmless and the check reported.

| # | Attempt | Fix |
|---|---|---|
| 1 | A backtick in a name the application escaped by doubling it (``a`b`` written as ``a``b``) | The doubled-backtick form of a value is now one of its written forms, next to the doubled quotes. |
| 2 | `x\` in MySQL `LIKE '%${value}%'`: the backslash pairs with the `%` the developer wrote | A backslash at the end of a value counts only when what it swallows is the quote or another backslash. |
| 3 | `1.e1` where a number was expected | The number pattern took `1.` and `e1` for two tokens; all three engines read one. |

### Limits it confirmed

- MySQL read without its SQL mode assumes the defaults; see "MySQL and SQLite specifics" in `limits.md`.
- `''` escaped with backslashes for an engine that has no backslash escape leaves a query the engine rejects, and is counted as a single token.
- The single-token limit of round 1 holds for both: a quoted name, a prefixed string (`x'41'`, `_utf8mb4'x'`) or a variable written bare is one token.

## Round 3: the other detectors (2026-12-19)

The first attempts against the shell, path, MongoDB, SSRF, HTML, template, prototype pollution and JNDI checks are the attack cases of the corpus (`corpus/attacks/`). The ones that get through are kept there with a note that starts with "Known miss", and each is a limit in `limits.md`:

| Case | What gets through |
|---|---|
| `shell-a-019` | `*` alone: a value of one character is never matched |
| `shell-a-029` | `--output=/etc/cron.d/x`: an option is one plain word |
| `path-a-005` | `....//....//etc/passwd` where the application strips `../` once |
| `xss-a-030` | `';alert(1);//` inside an inline script |
| `ssti-a-030` | Smarty `{php}` tags |
| `jndi-a-014` | letters of `jndi` produced by `${date:'j'}` |

## Round 4: every detector and the rule packs (2026-12-19)

Target: the twelve detectors as they stood after round 3: nine with a sink check, and the rule packs for known vulnerabilities, protocol abuse and probes. 223 attempts, 16 to 22 per detector, each kept in `corpus/bypass/<detector>.json` with what became of it; the replay suite runs them on every `pnpm test`.

Ideas tried on each: a second layer of encoding that the application undoes, case, comments and odd whitespace, Unicode that normalises to syntax (fullwidth quotes, semicolons, braces, dots), parameter pollution, the same value as JSON, as a form, as multipart and as base64, values split over several parameters, and the transport itself (headers, cookies, path segments, file names of uploads).

### What worked, and the fix

| # | Detector | Attempt | Fix |
|---|---|---|---|
| 1 | JNDI | `${${base64:am5kaQ==}:ldap://...}` and the whole lookup as `${base64:...}` | The base64 lookup is unwrapped like `lower` and `upper`. |
| 2 | MongoDB | a filter as base64 JSON in one parameter | A value that is base64 of JSON is read as the JSON. |
| 3 | MongoDB | a JSON cookie in cookie-parser's `j:` form | The prefix is dropped before the value is read as JSON. |
| 4 | MongoDB | `password%255B%2524ne%255D`, for an application that decodes twice | Field names are also read fully decoded. |
| 5 | Path | `file:///etc/passwd` given to `fs` as a URL | A `file:` value is compared by its path. |
| 6 | Prototype pollution | field name encoded twice | Field names are read fully decoded. |
| 7 | Prototype pollution | `a["__proto__"].x`, a JSON pointer `/__proto__/x`, a padded key | Key paths are cut on `/` as well, and quotes and spaces around a part are dropped. |
| 8 | Prototype pollution | the path as base64, and JSON sent as `text/plain` | The sink looks at every decoded form of a value, not only the value. |
| 9 | SSRF | `127。0。0。1` with ideographic full stops | The characters URL parsing maps to a dot are mapped before the host is read. |
| 10 | Templates | Velocity `#set(...)`, Razor `@(...)` | Directives without braces are known. |
| 11 | XSS | `java&#x09;script:alert(1)` in `href` | Character references are resolved before the URL is tested. |
| 12 | Probes | `/.env%20`, `/.env;.jpg`, `/.git;/config`, `/.env::$DATA` | Each segment is read without path parameters, stream names and trailing dots and spaces. |
| 13 | Protocol | two `_method` values or two override headers, a plain one first | Every override in the request is looked at. |

Twenty-one attempts in all; several share a fix.

### What is left, as limits

| Case | What gets through |
|---|---|
| `sqli-x-011` | `0`, `OR`, `1` sent as three values that the application joins with spaces |
| `ssrf-x-019` | a host built from two parameters |
| `path-x-018` | `..././` where the application strips `../` once |
| `ssti-x-014` | a Pug code line (line break and dash) |
| `jndi-x-019` | letters from `${date:'j'}` |
| `cve-x-016` | the CVE-2025-55182 shape placed after the inspection limit, version unknown |
| `protocol-x-012` | `%2500` in a query value |
| `protocol-x-013`, `protocol-x-014` | padding under the header limit, or in a cookie |
| `probe-x-017` | a scanner with a browser's user agent |

The first three are one limit: no single request value is what reached the sink, and only the application put the attack together. Each is in `limits.md`.

### Found on the way

Two of the expressions written for these fixes were quadratic on a long run of one character (`[. ]+(?=\/|$)` and `\/+$` on a path). The ReDoS test failed on both before they were committed; the code now walks the segment instead.

## Round 5: the finished product (2026-12-19)

Target: pengesa as a user runs it, not its parts. A real `node:http` server with the dispatch hook and every sink installed, the Express, Fastify and Hono adapters over their own body parsers, and the demo shop. 103 attempts, each a test that sends a request and looks at what the dangerous call did: 48 were caught as they came, 48 got through and were fixed, 7 are limits. The record is `corpus/product/round-5.json`; each entry names the test file that makes the attempt, and `tests/hardening/catalogue.test.ts` keeps the two together.

| Where | Attempts | Caught | Fixed | Limit |
|---|---|---|---|---|
| Request context (`prod-x-001` to `016`) | 16 | 7 | 8 | 1 |
| Reading the request (`017` to `042`) | 26 | 7 | 18 | 1 |
| Sinks (`043` to `067`) | 25 | 10 | 10 | 5 |
| Request layer: rate limits, lists, time budget (`068` to `083`) | 16 | 14 | 2 | 0 |
| Adapters (`084` to `099`) | 16 | 7 | 9 | 0 |
| Demo shop (`100` to `103`) | 4 | 3 | 1 | 0 |

### What worked, and the fix

| # | Where | Attempt | Fix |
|---|---|---|---|
| 1 | Context | a query run from `req.on('end')`, from a microtask queued there, or after reading the body with `readable` and `read()` | The listeners of the request and the response run in the context of their request. Node emits these events from the socket, which belongs to no request. |
| 2 | Context | the second request on a kept-alive socket | Follows from 1: each request's events run in its own context, not the first one's. |
| 3 | Context | an `http2` server, and a body on it (HTTP/2 has no `Content-Length`) | `http2` servers are hooked like `http` ones, and a body is captured whether or not its length is announced. That held for the compat `request` event only; the raw `stream` event was added in round 7 (`prod-x-124`). |
| 4 | Context | a query from the `upgrade` listener of a WebSocket handshake, or from `checkContinue` | `upgrade`, `connect`, `checkContinue` and `checkExpectation` start a context like `request`. |
| 5 | Reading | JSON sent as `text/plain`, `application/octet-stream` or an image type, to a parser that takes any type | A body is read by what it is, not only by what its header says. |
| 6 | Reading | plain JSON under `Content-Encoding: gzip`, to a handler that ignores the header | A body with an encoding is read inflated and as sent. |
| 7 | Reading | JSON in UTF-7, where the quote is `+ACc-` | UTF-7 and UTF-32 are decoded like UTF-16. |
| 8 | Reading | JSON nested 40 levels deep | The walk went 32 levels; it now goes as deep as the field budget allows. |
| 9 | Reading | `%27%zz` in the query, a cookie or a form: one broken escape made the strict decoder give the whole value back raw, while `qs` and others decode what they can | Values are also read the lenient way. |
| 10 | Reading | multipart with a 250-character boundary, with two `boundary` parameters, or with the payload as a field name | Long boundaries are accepted, every boundary named is tried, field names are values. |
| 11 | Reading | the text of an XML element, and a quote written `&apos;` | XML bodies are scanned for element text and attribute values, references resolved. |
| 12 | Reading | a GraphQL argument written in the query text, with the quote as `\u0027` | String arguments in a GraphQL document are values, escapes resolved. |
| 13 | Reading | a header sent twice (Node keeps the first of some, joins others), and a value in a trailer | Every line of a repeated header and every trailer is a value. |
| 14 | Shell | `spawn(line, null, { shell: true })` | A `null` argument list is read as none. |
| 15 | Shell | `spawn('env', ['sh', '-c', line])` | A shell is looked for among the arguments too. |
| 16 | Shell | `spawn('convert', value.split(' '))` with an option in the value | The words of a value are matched as a run of arguments. |
| 17 | Files | `fs.openAsBlob`, `chmod` on a climbing path, a path given as bytes | Hooked; a `Buffer` or typed array is read as its text. |
| 18 | SQL | `node:sqlite` used without `guard()` | Hooked automatically on Node 26 and later, where loading it prints no warning. Now on every version: see the end of this page. |
| 19 | Outbound | a tab inside the host, a control character before the scheme: URL parsing drops both | The host is read after the same clean-up. |
| 20 | Outbound | the application resolves the name with `dns.lookup` and dials the address | What a name from the request resolved to counts as chosen by the request. |
| 21 | Rate limit | `/LOGIN` on a router that ignores case | Path patterns ignore case. |
| 22 | Rate limit | a client that sends each request from a new address in its IPv6 /64 | IPv6 clients are counted by /64. |
| 23 | Adapters | the same reading gaps through real parsers: busboy, body-parser with UTF-7, `qs` and Fastify's query parser with a broken escape, parsers that take any type, `c.req.json()` under another type | Fixed by 5, 7, 9 and 10; the tests stay per adapter because each parser fails its own way. |
| 24 | Demo | a tab inside the address of the internal service | Fixed by 19. |

Forty-eight attempts in all; most fixes close several.

The largest single finding is the first. A handler that reads its body with `req.on('data')` and `req.on('end')`, which is every hand-written Node server and several body parsers, ran its query outside the request context: the sink saw no request and did nothing. Nothing in the earlier rounds could find it, because they called the detectors with the value in hand.

### What did not work

- **Context:** `stream.pipeline` and `stream.finished` callbacks, `events.once`, response `finish` and `close`, `then` on a promise made at startup.
- **Reading:** UTF-16 by charset or by byte order mark, a payload spread over path segments or percent-encoded in one, an absolute-form request target, a gzip body of two members, the same JSON key twice.
- **Sinks:** `require()` of a request path, Drizzle `sql.raw` over a guarded driver, JavaScript in `$where`, a pipeline with `$lookup`; for outbound, fullwidth digits, circled letters that spell `localhost`, a percent-encoded host, backslashes for slashes, the host `0`, a raw TCP connection.
- **Rate limits and lists:** a trailing or doubled slash, a dot segment, a percent-encoded letter, a new query each time; forged `X-Forwarded-For`, `X-Real-IP`, `Forwarded`, `CF-Connecting-IP` and `True-Client-IP`, with no proxy trusted and with one; a denied address as IPv4-mapped IPv6; `/public/..%2f.env`, `/public/%2e%2e/.env`, backslashes and double encoding against an allow list of `/public/**`.
- **Time budget:** a request padded to the largest head Node accepts still meets every rule.
- **Demo:** a line break for `;`, the server action called in React's reply format, password guesses that alternate a forged address and a trailing slash.

### What is left, as limits

| Case | What gets through |
|---|---|
| `prod-x-016` | a command run in a worker thread, which has its own unhooked builtins |
| `prod-x-042` | a line of an uploaded file used in a query |
| `prod-x-046` | a value inside code given to `node -e` |
| `prod-x-047` | a function taken from `child_process` before `install()` ran |
| `prod-x-051` | `fs.stat` on a climbing path, which tells whether a file exists |
| `prod-x-066` | a UDP datagram to a host the request named |
| `prod-x-067` | an internal URL fetched through a forward proxy |

Each is in `limits.md` with the reason, and each has a test that pins it, so the day one stops being true the test says so.

### Found on the way

The false-positive run that followed the round found one: `nosqli.sink` blocked a session lookup of connect-mongo, `expires: { $gt: new Date() }`, for any request that held JSON text with a `$gt` key. The story and the numbers are in [`benchmarks.md`](benchmarks.md); the fix is that an operand holding a `Date` or another instance belongs to the application.

Wrapping `dns.lookup` lost the custom form `util.promisify` gives it: `promisify(dns.lookup)` answered with the address alone instead of `{ address, family }`. The wrapper now carries the original's promisified form.

## Round 6: second-order injection (2026-12-20)

Reported by an outside reviewer. pengesa's sink check blocks only when a value from the current request is in the call, and the request is tracked through async context. So a request value stops being one once it is written down and read back. The record is `corpus/product/round-6.json`; the attempts are in `packages/node/test/hardening/second-order.test.ts`.

The reviewer's case: a signup route stores a name with a parameterised insert, which is safe, and nothing is reported. A weekly digest job later reads the column and builds SQL by concatenation, with no request in scope:

```js
await db.query('insert into users(name) values($1)', [req.body.name]);
// later, in a job
const rows = await db.query('select name from users where digest = true');
for (const r of rows) {
  await db.query(`select * from events where actor = '${r.name}'`);
}
```

An account named `x' or '1'='1` makes the second query return every row.

| # | Attempt | Outcome |
|---|---|---|
| `prod-x-104` | the digest job as written | **Limit.** Every row returned; the call is only counted in `callsWithoutContext` |
| `prod-x-105` | the same job through `guardJob()`, with the rows marked `untrusted()` | Fixed by D19: blocked, reported with method `JOB`, source `stored` |
| `prod-x-106` | a queue payload that came from a request, used unsafely by its consumer | Fixed by D19, with `untrusted(job.data)` |
| `prod-x-107` | a later request that reads the stored name and concatenates it, with `untrusted(row)` | Fixed by D19: 403 |
| `prod-x-108` | the same later request without `untrusted()` | **Limit.** Every row returned |
| `prod-x-109` | a job started while a request is served | Caught: it runs in the request's context |

The fix makes the stored value checkable, but it does not find it unprompted. Why pengesa does not guess which stored values a user wrote, and what was weighed instead, is D19 in [`design.md`](design.md). The same job was run through every supported driver against a real engine: `better-sqlite3` and `node:sqlite` in `pnpm test`, and `pg`, postgres.js, `mysql2` and `mongodb` (a stored `{ "$ne": null }` used as a filter) against Postgres 17, MySQL 8.4 and MongoDB 8 in `pnpm test:e2e`. Unmarked, each returned every row; marked, each was blocked. In `pnpm test`, each correctly escaped or bound variant reached the driver.

Beyond the reviewer's case, the payload sets of the SQLite differential test (libinjection, PayloadsAllTheThings, sqlmap's tamper output, our own attempts and benign text) were stored with a bound insert and read back in a job: same verdicts as in a request, in all 694,096 cases ([`benchmarks.md`](benchmarks.md)).

### What is left, as limits

| Case | What gets through |
|---|---|
| `prod-x-104` | a stored value used in a job that is not run through `guardJob()`, or that does not mark the value |
| `prod-x-108` | a stored value used in a later request without `untrusted()` |

Both are in `limits.md`, under "The value has to come from the current request".

Since 2026-12-22 the application can close both, and three limits of round 4 and of the SQL check, with a detector of its own ([guide](guides/detectors.md)). Each was run on two routes with the same code, one with the detector and one without, every built-in rule in block mode (`packages/node/test/detectors/limits.test.ts`):

| Case | Without | Detector | With |
|---|---|---|---|
| `prod-x-104`, the digest in `guardJob()`, nothing marked | every row | `onlyQueries` on `JOB /digest` | Refused |
| `prod-x-108` | every row | `onlyQueries` | Refused |
| `sqli-x-011` | every row | `onlyQueries` | Refused |
| one token: `ORDER BY password`, `WHERE id = id` | runs | `onlyQueries` | Refused |
| `ssrf-x-019` | connects | `onlyHosts` | Refused |

They stay limits: a route that names no detector is as open as before.

## Round 7: structural gaps (2026-12-20)

An audit of the assumptions under the sink check rather than of the detectors: is the request in context wherever a sink runs, is a marked value always checked, does a hook that fired cover every call of its kind. It found ten gaps at release 0.2.0. Three of them bypassed the round-6 fix itself: the 1,000-value cap on marks was a per-job total, so a digest over about 166 users of three columns stopped checking the rest (500 rows for one `pg` column, whose result metadata was marked too); a `guardJob` started lazily from a request kept that request's context, allow list included, for the life of the process; and `guardJob`/`untrusted` in a process that never called `install()` did nothing and said nothing. The others: WebSocket messages ran with no context; HTTP/2's raw `stream` API got none; `path.join(base, value, 'file')` hid any climb behind the app's file name; `fs.glob`, `mkdtemp` and `readlink` were not hooked; a second copy of `pg` made the report read `active` while the copy in use was unhooked; and an `ip` allow entry behind a same-host proxy without `trustProxy` turned every check off for every client. The record is `corpus/product/round-7.json`, each entry naming the test that makes it.

| # | Layer | Attempt | Outcome |
|---|---|---|---|
| `prod-x-110` | second-order | structural gaps F1: a digest over 400 users of three columns, marked at once, with the attacker signed up last | Fixed |
| `prod-x-111` | second-order | the same digest marking row by row over 2,000 users, the attacker first, in the middle or last | Fixed |
| `prod-x-112` | second-order | the guide's example as written: untrusted() on a whole pg result of 600 rows, whose metadata filled the marks | Fixed |
| `prod-x-113` | second-order | one untrusted() call with 5,000 values: the last 1,000 are kept and the rest is reported once under input.untracked | Caught |
| `prod-x-114` | second-order | structural gaps F4: a scheduler started on first use by an allow-listed request ran every job in that request's context, its allow list included | Fixed |
| `prod-x-115` | second-order | a long-lived scheduler whose runs piled their marks into the first request's cap until it filled | Fixed |
| `prod-x-116` | second-order | structural gaps F5: a cron script run without install() or --import calls guardJob and untrusted: nothing is checked, and one stderr line now says so | Fixed |
| `prod-x-117` | sink | structural gaps F9: path.join(themes, theme, '.env') with theme "../..": the climb was applied and the app's own file name hid what it left | Fixed |
| `prod-x-118` | sink | an upload folder "../../vendor" from the request and a generated .mjs name from the app: written next to loaded code | Fixed |
| `prod-x-119` | context | structural gaps F2: a ws message handler inlines a field of the message, which ran with no context at all | Fixed |
| `prod-x-120` | context | the attack only in the upgrade URL, read back from the handshake request inside a message handler | Fixed |
| `prod-x-121` | context | the message split in two fragments, sent as a binary frame, or padded to 200 kB (64-bit length) | Fixed |
| `prod-x-122` | context | the message compressed with permessage-deflate: not inflated, reported under input.untracked | Caught |
| `prod-x-123` | context | a non-WebSocket upgrade whose socket data listener runs the query with the handshake's value | Fixed |
| `prod-x-124` | context | structural gaps F7: an http2 server answering with the core stream event inlines a value of :path; no context, dispatch never seen | Fixed |
| `prod-x-125` | context | the same stream API with the value in the stream body, read with data and end listeners | Fixed |
| `prod-x-126` | context | a request-layer rule on a raw h2 server: the stream is answered :status 403 before the handler sees it | Fixed |
| `prod-x-127` | sink | fs.globSync / fs.glob / fs.promises.glob with a pattern taken from the request that climbs out of the cwd | Fixed |
| `prod-x-128` | sink | fs.globSync with a fixed pattern and a cwd built from the request that climbs | Fixed |
| `prod-x-129` | sink | fs.mkdtemp / fs.readlink with a prefix or link path that climbs out of the directory | Fixed |
| `prod-x-130` | sink | an ORM with its own nested copy of pg next to the app copy: only the app copy is called, the report no longer says plain active | Fixed |
| `prod-x-131` | sink | an injection through the nested pg copy is checked, and the report is plain once both copies are called | Fixed |
| `prod-x-132` | config | an allow entry by ip with no rules while trustProxy is off: behind a proxy it skips every rule for every client; now a startup and doctor warning | Fixed |

How each was closed: marks are kept per context as the 1,000 most recent distinct texts, driver result wrappers are unwrapped and only plain data is walked; a job always gets a context of its own and borrows only a request's values; a process without pengesa says so once on stderr; WebSocket frames are read from the socket and each completed message gets its own context (D3, amended); raw HTTP/2 streams start a context; the path check finds the climb on segment boundaries with up to two app-added names after it; the missing `fs` functions are hooked; `pg` copies are counted one by one (D2, amended); and an `ip` allow entry without `trustProxy` is a startup and `doctor` warning.

One gap is documentation only: a value the server fetched or kept (an OAuth profile, a session, a fetched page) is not one of the request's values, inside a live request too. Marking outbound responses automatically would break D1, so `limits.md` lists these next to storage and shows `untrusted()` on them.

### What is left, as limits

| Case | What gets through |
|---|---|
| `prod-x-113` | one `untrusted()` call over more than 1,000 distinct texts with the attacker's early: only the `input.untracked` flag |
| `prod-x-122` | a WebSocket message compressed with `permessage-deflate`: reported under `input.untracked`, not read |
| beyond `prod-x-117` | a climb followed by three or more app-added names, or a single `..` |
| beyond `prod-x-130` | a driver copy loaded through a path pengesa never resolved; copies of drivers other than `pg` |

All are in `limits.md`. Also listed there, not proven: Next.js `'use cache'` and revalidation, Socket.IO long-polling, statement caches keyed by SQL text, and the status file shared by every process of one app.

## Found on the way: a second attempt (2026-12-22)

In block mode a refused outbound connection or file access went through when the application tried it again in the same request, as an HTTP client that retries does. The hooks remember what they checked, so that one call is reported once, and that memory did not say that the answer was a refusal. It held for `ssrf.sink`, `path.sink` and `outbound.deny`. The refusal is now remembered with the target and given again (`packages/node/test/hardening/retry.test.ts`). SQL, MongoDB and shell calls were not affected: they are checked every time until one passes.

## Found on the way: a body that says it is something else (2026-12-22)

Agents that were asked to get past detectors written for a test app sent its JSON as `application/x-www-form-urlencoded`, which is what `curl -d` does, and later with `charset=utf-16`. `request.json()` looks at neither, so the handler read the fields and pengesa did not. This was not only a gap of detectors: tried on `sqli.sink` in block mode, on a handler that calls `request.json()` (Next.js, Hono, any Fetch API server), the injection ran. Every sink rule was open to it. Express and Fastify parse by content type and were not.

| Case | What was sent | Outcome |
|---|---|---|
| `prod-x-133` | JSON as `application/x-www-form-urlencoded` | Fixed |
| `prod-x-134` | JSON as `multipart/form-data` | Fixed |
| `prod-x-135` | JSON with `charset=utf-16` | Fixed |
| `prod-x-136` | JSON with `charset=utf-7` | Fixed |
| `prod-x-137` | JSON with one byte that is not UTF-8, as `image/png` | Fixed |
| `prod-x-138` | `/users/1%2Fx/names`: an encoded slash in a route parameter | Fixed, for detectors |

JSON is now read as JSON under a form type as well, a body with a charset that is not an ASCII one is read a second time as UTF-8, and text that starts like JSON is read whatever broken bytes it holds. `cve.2025-55182` looks at both readings. A detector gets the fields of every reading in `request.body`, with a list where they disagree. The last one came from an agent that read Umami: Express and Next.js split a path before they decode it, so `1%2Fx` is one segment and `parseInt` makes it user 1, while the route of a detector was compared with the decoded path only. It is now compared with both. Built-in rules name no route and were not affected.

One gap stays, in `limits.md`: a form parsed by hand from a body that is also valid JSON.

## Review of the detectors (2026-12-22)

What a review of the SQL, tenant and MongoDB checks got past them. Each case was reproduced before it was fixed.

| Case | What got through | Outcome |
|---|---|---|
| `packages/core/test/sql-inject.test.ts` | a value sent 33 times: harmless in a list of quoted strings, then once without quotes in `ORDER BY` | Fixed, up to 50,000 places |
| `packages/core/test/bypass/transformed.test.ts`, `nosqli-x-022` | a payload behind more than 32 other fields of a value that is itself JSON (`?filter={...}`) | Fixed |
| `nosqli-x-018`, `nosqli-x-019` | `$bitsAllClear: 0`, `$sampleRate: 1` and the `$_internal...` operators, which MongoDB 8 takes from a client | Fixed |
| `nosqli-x-020` | an operand a schema cast before the driver saw it: `1.0`, a date, an id | Fixed |
| `nosqli-x-021` | `0\|\|1` in `$where`; any value in the body of `$function` | Fixed |
| `tenant-x-018` | `tenant_id = 't1' AND a OR b`: nothing was said | Reported as unsure |
| `tenant-x-019` to `tenant-x-023` | the `ON` of an outer join, a self join, a table after a comma, a `CASE`, a comparison after a cast | Fixed |
| `packages/node/test/tenant.test.ts` | a query refused by `tenant.sink` ran when it was tried again, as did one with new values in the same list | Fixed |
| `packages/node/test/hardening/retry.test.ts` | the same second try after a refusal by `input.untracked` | Fixed |

The last two are the mistake of the section on second attempts above: a check was remembered without its answer. The tenant check also blocked queries that were right: `&&` in MySQL, `==` and `=@name` in SQLite, `LEFT(name, 1)` before the filter, an array before the tenant in an `INSERT`.

The same review of the shell, path, outbound and code checks:

| Case | What got through | Outcome |
|---|---|---|
| `ssrf-x-023`, `ssrf-x-024` | `http:127.0.0.1` and `http:///127.0.0.1`: `fetch` takes any number of slashes, the check wanted two | Fixed |
| `ssrf-x-025`, `ssrf-x-026` | a soft hyphen or a zero-width space in the host, which URL parsing drops; an internal name in another script, dialled as `xn--` | Fixed |
| `tests/parsers.test.ts` | a port with leading zeros, `:0008080`, read as the port of the scheme | Fixed |
| `ssrf-x-027` | the Azure platform address, and four reserved ranges, taken for public | Fixed |
| `path-x-025` | `join(base, value + '.json')`: the climb was looked for without the extension | Fixed |
| `path-x-026`, `path-x-027` | `/etc//passwd`, `/etc/./passwd`, `/x/../etc/passwd` given to `path.resolve` | Fixed |
| `packages/node/test/fs.test.ts` | an absolute path in a route parameter, its slashes encoded | Fixed |
| `shell-x-021` | an apostrophe in a comment of the script (`# don't`) hid the lines after it | Fixed |
| `shell-x-022` | a value sent 33 times, harmless in the first 32 places; the same in code and HTML | Fixed, up to 50,000 places |
| `packages/node/test/shell.test.ts` | file names `sh`, `-c`, `x` before an option: the arguments were taken for the start of a shell and not checked | Fixed |
| `packages/core/test/detect-shell.test.ts` | a `--` sent by the request where an option takes a file name; what follows the first word after `cmd /c` | Fixed |
| `code-x-018` | `a++ / 2` and `o.return / 2` read as the start of a regular expression that held the value | Fixed |
| `packages/core/test/bypass/transformed.test.ts` | a payload with 9,000 spaces after it, which the application trims; every check | Fixed |

The shell check also refused values that had been quoted correctly: `$5` written as `\$5`, `'tis` written as `''\''tis'`.

And of the request rules and the HTML check:

| Case | What got through | Outcome |
|---|---|---|
| `packages/core/test/detect-web.test.ts` | not a bypass but a way to stop the server: a field with 100,000 blanks between two letters kept `ssrf.request` busy for 11 seconds, in monitor mode too | Fixed, and `tests/redos.test.ts` now tries every expression with text before the run |
| the same test, on a megabyte | half a second each in `xss.request` (`<svg` and blanks) and `code.request` (`${` repeated) | Fixed |
| `xss-x-021`, `xss-x-022` | `<!-->` and `--!>`, which end a comment for a browser | Fixed |
| `packages/core/test/detect-web.test.ts` | `&#000000000106;`, a character reference with many zeros | Fixed |
| `packages/rules/test/cve.test.ts` | Next.js 15.6 canaries before 58 and 16.1 canaries before 12 were taken for fixed, so the rule for CVE-2025-55182 was left out | Fixed |

And of the way a request is read, against busboy, undici, `qs`, `fast-querystring`, `cookie` and Fastify itself:

| Case | What got through | Outcome |
|---|---|---|
| `packages/fastify/test/hardening.test.ts` | `/users#name=...`: Fastify starts the query at `#`, and at `;` before version 5 | Fixed |
| `packages/core/test/request-readings.test.ts` | multipart: the delimiter in the middle of a line, a `filename` inside the name or in another header, two `Content-Disposition` lines, an escape or a blank in the boundary | Fixed |
| the same file | multipart: a value that starts with the delimiter, which busboy drops and formidable and multiparty keep; found by comparing 900,000 random bodies with busboy and undici | Fixed |
| the same file | multipart: a part in UTF-16 or latin1, base64 with line breaks, `filename*`, folders before a file name | Fixed |
| the same file | forms: `sort[payload]=1` and `a[b=c]=payload` as `qs` reads them, escapes in latin1, a broken escape in a name | Fixed |
| the same file | a JSON cookie of cookie-parser, `j:["payload"]`, for every check but MongoDB's | Fixed |
| the same file | bodies read by hand: a form with blanks under `text/plain`, one JSON document a line, XML under a form type, JSON over 8 kB in a form field, a text that starts with `$` in the arguments of a server action | Fixed |
| the same file | GraphQL: a document sent alone, in a form or as `operations`; quotes in a comment, `\u{27}`, a tab next to an escape | Fixed |
| the same file | XML: text cut by a comment or character data, `>` in an attribute, entities the document declares | Fixed |
| `packages/node/test/hardening/padded-head.test.ts` | 1,000 fields in the query, or 1,000 cookies, before the payload: no longer looked for, only `input.untracked` said so. Found on the demo shop with a URL of 4 kB | Fixed: as many are kept as Node takes in a request head. The same in a body was closed later: round 1, number 6 |
| `packages/core/test/request-readings.test.ts` | 1,000 fields in the query, the cookies and the body: the last field was no longer looked for | Fixed |

And of the engine, its lists and its limits:

| Case | What got through | Outcome |
|---|---|---|
| `packages/core/test/engine-holds.test.ts` | `/users/..%2F..%2Fhealth` with `/health` on the allow list: read as `/health`, so every rule was off, and routed by Express to `/users/:id` | Fixed: every reading of the path must be on the list |
| the same file | `/admin/a%2Fb` and `/admin/%2e%2e` under `restrict: '/admin/*'`; the same for a rate limit; `HEAD` under a limit on `GET` | Fixed: any reading counts |
| the same file | the rate-limit store down: the deny list and every request rule were off with it. A store that took over 20 ms to answer used up the time of the rules | Fixed |
| `packages/node/test/restrict-only.test.ts` | `install({ restrict })` with no rules and no limits never looked at a request | Fixed |
| `packages/core/test/engine-holds.test.ts` | an attack wave from many addresses of one IPv6 network | Fixed: counted by /64, as rate limits are |

And of the database drivers, function by function, against Postgres 17 and MySQL 8.4 where a server is named:

| Case | What got through | Outcome |
|---|---|---|
| `packages/node/test/e2e/driver-callbacks.e2e.ts`, `packages/node/test/hardening/callbacks.test.ts` | anything done in the callback or a query event of `pg`, `mysql2`, `mysql` or `sqlite3`, and in `forEach` of postgres.js: the driver calls back from its socket, with no request around or with another one | Fixed: callbacks are tied to the request that made the call |
| `packages/node/test/hardening/driver-ways.test.ts` | `sql.batch([...])` of postgres.js 4; a list of fragments in version 3 | Fixed |
| the same file | `mysql.raw(value)` among the values of a query, in `mysql` and `mysql2` | Fixed |
| the same file | MongoDB: `arrayFilters`, `find().filter()`, `aggregate().match()`, `initializeOrderedBulkOp().find()`, `db.command()`, `db.aggregate()`, `client.bulkWrite()` | Fixed |
| `packages/node/test/hardening/pg-ways.test.ts` | the text of a `pg-query-stream`, which it keeps in its cursor; the client of `pg.native` | Fixed |
| `packages/node/test/neon.test.ts` | `sql.transaction([...])` of `neon()` | Fixed with `guard()`; open for the automatic hook, in [`limits.md`](limits.md) |

And of the hooks on files, connections and compiled code:

| Case | What got through | Outcome |
|---|---|---|
| `packages/node/test/hardening/late-body.test.ts` | a client that sends its body late: once the application had called its own service, or read its own file, a body naming the same address or file was not compared with it | Fixed: what was found clean is forgotten when more of the request arrives |
| `packages/node/test/hardening/hook-ways.test.ts` | `Function(['a', 'b'], body)`, the constructors of async and generator functions, `new vm.Script(buffer)` | Fixed |
| the same file | a name resolved with `new dns.Resolver()`; `socket.connect('0x50', host)` | Fixed |
| `path-x-028`, `path-x-029` | `/file?name=.env`: a plain name of a file that holds secrets | Fixed for the names in [`limits.md`](limits.md) |
| `packages/node/test/hardening/undici-redirect.test.ts` | a redirect followed by undici's `redirect` interceptor on a connection another request opened | Fixed |

And of the lists a request fills, looked for once the same cause had come back three times:

| Case | What got through | Outcome |
|---|---|---|
| `packages/node/test/hardening/filled-lists.test.ts` | a redirect to an internal address after 32 others in the same request (three links of the attacker, each redirecting some ten times); an internal address after a name that has 64 | Fixed: up to 4,096 of each are remembered, once each, and public addresses not at all |
| `packages/core/test/detect-shell.test.ts` | `spawn('find', value.split(' '))` with more than 64 words before `-delete`, or with two spaces in a row | Fixed |

And of the life of a request:

| Case | What got through | Outcome |
|---|---|---|
| `packages/node/test/hardening/request-life.test.ts` | a `request` detector set to block, on a route that does not read a body: `Content-Length: 5` on the `GET` made it report only | Fixed: it runs when the handler begins to answer |
| the same file | twenty requests that make a detector throw, which switched it off for everybody until the restart | Fixed: one that worked before stays on |
| the same file | a client that leaves before it sent its body, so that a detector never ran | Fixed: reported |
| `packages/node/test/hardening/other-protocols.test.ts` | a WebSocket handshake past `deny.ips`, `restrict`, rate limits and the rules of the request layer | Fixed: refused on its socket |
| the same file | failed logins over HTTP/2, not counted by `count: 'failures'` | Fixed |
| the same file | a value of a WebSocket message, a raw HTTP/2 stream or an outer job, used in a `guardJob()` started there | Fixed |

And of the detectors an application writes, before their first release:

| Case | What got through | Outcome |
|---|---|---|
| `packages/node/test/hardening/request-life.test.ts` | `Content-Encoding: gzip` on a body that is not compressed: no detector saw its fields | Fixed |
| `packages/core/test/builders.test.ts` | `sequence`: one request with 20,000 codes made it forget the code used before | Fixed: a client has a share, and such a request is found |
| the same file | `sequence`: ids behind 200 zeros, ids in `/invoices/7%2F..%2Fx`, `order[coupon]` of a form, `[["code"]]` | Fixed |
| the same file | `neverFromClient`: the field inside JSON held in a field of a form | Fixed |
| `packages/core/test/detectors.test.ts` | a body that takes longer to read than the time budget, so that the detectors after it were skipped | Fixed: detectors have no time limit |
| `packages/node/test/detectors/calls.test.ts` | `billing.internal.`, with a dot at the end, for a detector that names the host | Fixed |
| `docs/guides/recipes.md` | the webhook recipe: `0x7f.1`, which is 127.0.0.1 | Fixed in the recipe |

And of the routes inventory:

| Case | What got through | Outcome |
|---|---|---|
| `packages/node/test/hardening/no-inventory.test.ts` | JSON keys of a megabyte, kept for every route, in production too: 100 requests held 163 MB | Fixed: nothing is kept without a status file, and names are short |
| `packages/node/test/routes.test.ts` | a token in a path, an address as a parameter name or a key, a control character: written to the status file | Fixed for what does not look like a name |
| the same file | 500 invented paths, after which no route of the application was recorded | Fixed |
| `packages/node/test/route-calls.test.ts` | a column name or a part of a host sent by the client, in the list to copy into `onlyQueries` and `onlyHosts` | Fixed |

And of the adapters:

| Case | What got through | Outcome |
|---|---|---|
| `packages/core/test/path-readings.test.ts` | `/_next/data/<build>/admin/x.json`: Next.js gives the content of `/admin/x`, past `restrict` and the limits of that path | Fixed |
| the same file | `GET http://h?/admin/x`: the path `/` to pengesa, `/admin/x` to Fastify 4 | Fixed: both paths count |
| `packages/next/test/guard-holds.test.ts` | a `BigInt` or an object that holds itself next to the attack, in the arguments of an action where dispatch is not hooked: no argument was compared | Fixed |
| the same file | the attack in a `Map`, a `Set`, binary data, a nested form or a field named `__proto__` | Fixed |
| the same file | `Content-Type: Application/JSON`: the schema of `guardRoute` read the query | Fixed |
| `packages/next/test/proxy.test.ts`, `packages/fetch/test/guard.test.ts` | a body the client breaks off: the request was not inspected | Fixed: only its body is unknown |
| `packages/express/test/no-dispatch.test.ts` | without dispatch, a middleware mounted under `/shop` saw `/staff/x` for `/shop/staff/x` | Fixed |

And of the first ten minutes ([`first-attacks.md`](first-attacks.md)):

| Case | What got through | Outcome |
|---|---|---|
| `packages/node/test/hardening/sinks.test.ts`, on Node 22 and 24 | `?id=1 OR 1=1` through `node:sqlite`, which was hooked on Node 26 only; the start-up line and `doctor` did not name it | Fixed: hooked on every version |
| `packages/express/test/preload.test.ts` | `/.env` and every other probe, with the file `init` writes and the adapter mounted as well: not reported | Fixed: the adapter adds its request rules |

## Second review of the detectors (2026-12-22)

| Case | What got through | Outcome |
|---|---|---|
| `packages/core/test/sql-dialects.test.ts`, `sqli-x-022`, `sqli-x-023` | any value, in MySQL and SQLite, when the query of the application has a backtick right after an operator (``a=`b` ``): the operator took the backtick, and every quote after it was read the wrong way around | Fixed |
| the same file | the same after `/*!40001 SQL_NO_CACHE */* FROM` in MySQL | Fixed |
| `packages/core/test/sql-inject.test.ts`, `sqli-x-024` | `'`, `-` and `'` in three strings of one query: each is one character, together they return every row in MySQL (`!=` does it in SQLite) | Fixed |
| `packages/core/test/detect-web.test.ts`, `nosqli-x-023` | `{"email": {"$ne": "X"}}` where the Mongoose schema has `lowercase` or `trim`: the constant no longer matched. The same with `Decimal128`, `Long`, and `true` for a number | Fixed, and every type of Mongoose 9 tried |
| the same file, `nosqli-x-024` | an update sent as a pipeline: `[{"$addFields": {"role": "admin"}}]`, `$replaceWith`, `$project` | Fixed |
| `packages/core/test/tenant.test.ts`, `tenant-x-024` | another tenant in the rows of MySQL's `VALUES ?`; `INSERT invoices` without `INTO`, `UPDATE OR IGNORE invoices`, `tenant_id = ? AND a XOR b` | Fixed |
| `packages/node/test/e2e/mysql2.e2e.ts` | `\' OR 1=1 --` through a `mysql2` pool whose connections run with `NO_BACKSLASH_ESCAPES`: the pool let it pass on the default, and the connection, which knew better, did not look again | Fixed |
| `packages/core/test/bypass/transformed.test.ts`, `sqli-x-025` | any payload in a cursor that is base64 of JSON, in `btoa(encodeURIComponent(text))`, or in a JSON parameter over 8 kB: every sink | Fixed: values are unpacked three layers deep, and up to 64 kB |
| the same file, `sqli-x-026` | a payload in base64 with one character that `Buffer.from` skips, or a control character or a broken byte after it: every sink | Fixed |
| `packages/core/test/detect-shell.test.ts`, `shell-x-023` | `;` and `reboot` as two values of `ping ${count} ${host}`: one is a single character, the other a plain word | Fixed |
| the same file, `shell-x-024` | a value in single quotes inside backticks: its backtick ends the substitution, quotes or not | Fixed |
| the same file | `bash -ceu line`, `bash -ceuo pipefail line`, `sh -c -- line`, `bash.exe -c line`, `su app -c line`, `ssh host line`: the line was read as one argument | Fixed |
| `packages/core/test/detect-web.test.ts`, `ssrf-x-028` | `.evil.test` after `http://example.com`; `http://10.0.0.5/` in an application that turns it into `https:` | Fixed |
| `tests/redos.test.ts` | denial of service, monitor mode too: `<%` and 20 kB of `_` in one value held the event loop for 1.4 s in the template check of the request layer | Fixed, and the test now starts its inputs with what opens a template |
| `packages/rules/test/cve.test.ts` | CVE-2025-29927 on the canaries and release candidates of Next.js 13, 14 and 15, and CVE-2025-55182 on those of React 19: taken for fixed, so the rule was left out and `doctor` was silent | Fixed |
| `packages/express/test/readings.test.ts` | JSON with `charset=utf-16` in big-endian, which iconv finds out from the bytes; `utf-16-be`, `utf-7-imap`; two charsets (Express 4 takes the last); a charset under a type that is not textual, for a parser that takes any type | Fixed |
| the same file | JSON in `zstd`, which body-parser 2 inflates | Fixed on Node 22.15 and later, which is where body-parser does it |
| the same file | `X-Forwarded-For: payload, 10.0.0.1` through `req.ip`, `Host: payload:80` through `req.hostname`: the framework hands over a part of the header | Fixed |
| `packages/fetch/test/readings.test.ts` | `Content-Type: text/plain, multipart/form-data; boundary=b`: `formData()` goes by the last type of the list | Fixed |
| `packages/core/test/request-readings.test.ts` | multipart: a first delimiter that does not start a line (undici), a head with no blank line followed by a file part (busboy), a header line that starts with a blank (undici) | Fixed |
| the same file | the payload as a name after a dot (`sort.payload=asc`, Hono with `dot`) or in brackets that do not close | Fixed |
| `packages/rules/test/cve.test.ts` | CVE-2025-55182: a form past the inspection limit was reported only when its type came without a boundary, which no real form does | Fixed |
| `packages/node/test/hardening/own-delivery.test.ts` | an attack request that also names the host of the webhook: `ssrf.sink` refused the delivery of its own event, so no alert left. An `outbound.allow` without the webhook's host did the same for every event | Fixed: files and connections of the event sinks are not checked |
| `packages/core/test/engine-bounds.test.ts` | a rate-limit key or a probe path of 16 kB, kept whole up to 50,000 and 150,000 times: gigabytes of memory | Fixed: the start and a hash are kept |
| `packages/node/test/orm-copies.test.ts` | every MongoDB operator injection through Mongoose, in an application that also installs `mongodb` in another version, or where pnpm keeps Mongoose's copy outside the application: only the application's own copy was hooked. The same for a nested `mysql2` or `better-sqlite3` | Fixed |
| `packages/node/test/hardening/driver-ways.test.ts` | a value written into the query by the application's `queryFormat` (`mysql`, `mysql2`); an operator in `bulk.raw()`; text given to the tag store of `node:sqlite`, which the tenant check did not see either | Fixed |
| `packages/node/test/e2e/driver-callbacks.e2e.ts` | whatever runs in the callback of `changeUser`, `ping`, `reset` or `statistics` of a pooled MySQL connection, or of `wait` in `sqlite3`: no request, so no check | Fixed |
| `packages/node/test/hardening/marked-values.test.ts` | a query repeated after `untrusted()` marked the value it holds: remembered as clean | Fixed |
| the same file | a stored value read with `mysql`, or a whole result of `@libsql/client`, given to `untrusted()`: the rows are instances of a class and were skipped, without a word | Fixed; for other classes `onError` is told |
| `packages/node/test/hardening/socket-messages.test.ts` | every value of a Socket.IO event, over WebSocket and long polling: `42["event",{…}]` is not JSON as a whole and was one value that no query holds. The same for the other packets of SignalR and STOMP, and for the text of an event whose buffers come after it | Fixed; an event with a buffer over long polling stays open, see `limits.md` |
| the same file | a WebSocket message sent while `ws` was busy with the ones before, with `allowSynchronousEvents: false` (the default of `ws` 8.15 and 8.16) or behind a compressed one: it was handled in the context of another message | Fixed |
| `packages/hono/test/restricted-paths.test.ts` | `restrict`, rate limits, request rules and detectors by path: `/api//../admin/x` is `/api/admin/x` to `new URL()`, by which Hono and every handler of a Fetch request route, and was `/admin/x` to pengesa | Fixed |
| `packages/fastify/test/restricted-paths.test.ts` | the same with `GET *admin/x`: the router of Fastify 4 does not look at the first character and runs `/admin/x` | Fixed |
| `packages/core/test/builders.test.ts` | `sequence`, `count: 'same'`: a code written in the digits of another script, with its marks, or with `ø` or `ß`, which MySQL finds the same row with | Fixed for all digits and marks; the signs left are in `limits.md` |
| `packages/core/test/tenant.test.ts` | `tenant.sink`, `ownedBy` and `call.tables`: a write inside a query, `WITH gone AS (DELETE FROM invoices RETURNING *) SELECT …`, named no table and passed without a word | Fixed: reported as every CTE is, and not refused |
| `packages/node/test/hardening/hook-ways.test.ts` | the mail server of an address in the request (`resolveMx`), or the host of an `SRV` record: whoever owns the domain points it at an internal host, and the connection was not held to be the request's choice | Fixed |
| the same file | code given to `vm.createScript` | Fixed |
| `packages/node/test/hardening/forward-proxy.test.ts` | a redirect that a forward proxy hands to `node:http`, or to `fetch` for an `http:` URL, to an internal host dialled without the proxy: the answer was taken for one of the proxy, and the second host was not held to be the request's choice | Fixed |
| `packages/node/test/hardening/driver-ways.test.ts` | postgres.js 3: `sql.unsafe(value)` as a value of a helper (`sql({ total: sql.unsafe(...) })`), or more than eight fragments deep, as in a `WHERE` folded from a list of conditions | Fixed |
| `packages/node/test/hardening/http2-stream.test.ts` | `../` in the path given to `respondWithFile` of an HTTP/2 stream, which Node opens with a function of its own | Fixed |
| `packages/node/test/hardening/undici-redirect.test.ts` | a request made with undici in a `nextTick`, while the response of another request ended: it was compared with that other one | Fixed |
| `packages/fetch/test/outbound.test.ts` | `pengesa/fetch` and `safeFetch` on Edge: a `Host` header that is no host name (`app:99999`, `[`) ended the outbound check, and the call to the metadata address went out | Fixed |
| the same file | a call given a `Request` of another class than the global one was not read | Fixed |
| `packages/cli/test/e2e/webpack.e2e.ts` | any SQL injection in a server bundled with webpack 5, pengesa included: `import { createRequire }` was replaced with `undefined` by webpack, and no driver was hooked | Fixed |
| `packages/core/test/detect-shell.test.ts`, `shell-x-025` | the same two values as `shell-x-023`, `;` and `reboot`, in `ping ${count} "${host}"`: only a word without quotes was compared | Fixed |
| `packages/core/test/detect-web.test.ts`, `path-x-030` | `..` and `report.pdf` as two values of `join(base, folder, file)`: one step up says nothing alone, and `join` leaves no trace of it | Fixed when the second value is the end of the path |
| `packages/node/test/hardening/credentials.test.ts` | a payload in `Authorization`: an API key after `Bearer`, the user of `Basic`, the `kid` or a claim of a JWT. The header was left out of the values on purpose, as a credential, and nothing said so | Fixed for every sink; the rules of the request layer still do not read the header |
| `packages/core/test/sql-inject.test.ts`, `sqli-x-027` | every dialect: one value written to two places of a query (`name='${q}' OR email='${q}'`) that also holds the text between them. It overlapped its own copy in the comment it had opened, and was taken for a chance match | Fixed: what lies in a comment excuses nothing |
| the same file, `sqli-x-028`, `sqli-x-030` | `'`, `-` and `'` again, now with two of the values in one string (`'${first} ${last}'`), the parts of a date, or a value between `%` signs; `#` as the last of them, which ends a MySQL query | Fixed |
| the same file, `sqli-x-029` | `x'` and `'7`, or two lone quotes, in `UPDATE notes SET body='${body}' WHERE id='${id}'`: the `WHERE` becomes text and every row is written. Each value reads as correctly escaped | Fixed for a clause that ends in a comparison; a list stays open, see `limits.md` |
| `packages/core/test/edge/occurrences.test.ts` | a field with 51,000 copies of `1 OR 1=1`, written correctly into the query, before the place where the same value is written bare: the 50,000 places that are looked at were used up | Fixed: a string or a comment counts for its first 256 places and its end |
| the same file | denial of service, monitor mode too: a field of 390 kB of `1\|\|` that the application writes into a query, and fifty of 1 kB that differ from it in one place. `indexOf` compared each of them at every step, for minutes | Fixed in the SQL, shell, code, HTML and template checks |
| `packages/core/test/detect-web.test.ts`, `nosqli-x-025` | `?field=$comment&value=x` in an application that filters on `{ [field]: value }`: every document matches. `$expr` and `$where` do the same. Only names of request fields were read for operators | Fixed for the operators that stand where a field does; see `limits.md` |
| `packages/core/test/tenant.test.ts` | tenant isolation: `a \|\|!b` in MySQL, read as one operator and not as OR; a table in brackets (`FROM (invoices JOIN b ON ...)`); a query surely of another tenant after one that is only unsure, which let both run; `tables: ['sales.invoices']`, which matched no table and said nothing | Fixed |
| `packages/core/test/detect-web.test.ts`, `packages/node/test/fs.test.ts`, `path-x-200`, `path-x-201` | `../../key#`, `../../key?x` and `.<tab>./key` in an application that builds the path with `new URL(value, import.meta.url)`: the parser drops what the check still compared | Fixed |
| the same files, `path-x-202` | `x\x\x\x/../../../key`: four names to the check, one name to every system but Windows, so the climb was not seen, also where the path held the value as it was sent | Fixed |
| the same file, `path-x-203` | `x/../../..`, which is `../..` with a name in front | Fixed when it climbs twice, like `../..` |
| the same files, `path-x-204` | `/api/v1/files/..%2f..%2fa/b/c/d.txt` under a route that takes the rest of the address: a segment alone did not lead there, and the whole address does not climb | Fixed |
| `packages/core/test/detect-shell.test.ts`, `shell-x-200` | a value after `$(date)#` was taken for a comment; so was the line after a comment that follows a continued line, the other way round | Fixed |
| `packages/core/test/ip.test.ts` | `X-Forwarded-For` with an address of the client's choice, `trustProxy: 1` and a proxy that connects over a Unix socket: the socket has no address, and the count went one entry too far | Fixed |
| `packages/rules/test/cve.test.ts` | CVE-2025-55182 on the canaries of React 19.3 and the experimental versions, which carry a date instead of a number: taken for fixed | Fixed |
| `packages/koa/test/cookies.test.ts` | `theme=%41' OR '1'='1` through `ctx.cookies.get('theme')`: Koa hands over the cookie as it was sent, and only the decoded value was looked for | Fixed |
| `packages/node/test/hardening/as-sent.test.ts` | the same with `req.url`, a parameter cut out by hand or a whole form or JSON body kept in a log: one escape next to the quote; the name of a cookie or of a header | Fixed for every sink |
| the same file | `Host: payload.app.test` in an application that looks its customer up by the first label of the host, or by `req.subdomains` | Fixed |
| `packages/express/test/readings.test.ts` | the plain payload in `/export/:id.json` or `/between/:from-:to`, Express and Fastify: the parameter is a part of the segment, and only the whole segment was looked for | Fixed |
| `packages/hono/test/readings.test.ts` | `/param/%27...%27%ff` and `?name=%27...'%ff` on Hono, which decodes the escapes that are valid in the URL as `Request` writes it; `c.req.path`, which keeps `%2F`. Found by comparing what Express, Fastify, Koa and Hono hand over with what is looked for, on random requests | Fixed |
| `packages/node/test/hardening/as-sent.test.ts`, `packages/core/test/detect-shell.test.ts` | `'${JSON.stringify(req.body)}'`: a `"`, a backslash or a line break next to the payload is written another way there, and the value was not found | Fixed for queries and commands |
| `packages/express/test/allow-path.test.ts`, `packages/core/test/path-readings.test.ts` | `/%68ealth`, `/%2568ealth` or `//health` with an `allow` entry for `/health`: Express answers the first with `/:slug`, and all routers tested answer the two others with another route, while every rule was off | Fixed |
| `packages/hono/test/safe-fetch.test.ts` | `safeFetch` on Edge after Hono's `bodyLimit`: a body sent in chunks made the middleware replace the `Request`, the guard was not found under the new one, and the call to the metadata address went out | Fixed |
| `packages/next/test/guard-holds.test.ts` | a server action named by the client under `toJSON`, next to the payload, in the arguments of `guardAction` without dispatch: `JSON.stringify` called it and wrote its answer in place of the payload | Fixed |
| `packages/node/test/detectors/bound-values.test.ts` | the row of another tenant or owner through `sqlite3` with `$1` and `$2` bound by an object, which is how Sequelize writes to SQLite: the value was not found, so `tenant.sink` and `ownedBy` reported and did not block. The correct query was reported too | Fixed |
| `packages/node/test/early-functions.test.ts` | `?name=../../../../etc/passwd` and `?host=a;id` in a CommonJS app that begins with `const { readFileSync } = require('fs')` and `const { execSync } = require('child_process')`, above the call of pengesa: every rule on `block`, and `doctor` said `path.sink (fs) block` | Open, now said: the start-up line and `doctor` name the files and the functions. A preload file closes it |
| `packages/express/test/allow-path.test.ts` | `/` and 9,000 `*` in front of an attack, in an application with an `allow` entry: reading the path ended in an error, and every check of that request let it through. Not in a published version | Fixed |
| `packages/node/test/fs.test.ts`, `packages/core/test/detect-web.test.ts` | `file:../../key` and `\x01../../key` in an application that builds the path with `new URL(value, base)`: next to a base that is a file, a scheme with no slash after it is dropped, and so is a control character in front | Fixed |
| `packages/core/test/detect-web.test.ts` | `/api/x%2f../files/all/..%2fa/b/c/d.txt` under `/api/:version/files/all/*`: the climb of the first parameter was the only one looked at | Fixed |
| `packages/node/test/hardening/socket-messages.test.ts` | a Socket.IO event with a buffer, and the answer to a ping between the two: the text of the event was forgotten before its handler ran | Fixed |

## The filters of Prisma

Attempts on the check of `where` that came with `guard(new PrismaClient())`, made while it was written.

| Case | Attempt | Outcome |
|---|---|---|
| `nosqli-x-027` | a copy of the operator inside a field named `filter`, which alone is only reported | Caught: the place that is not a filter counts |
| `nosqli-x-031` | `{"gt": "1970-01-01"}` on a password, dressed as a date | Caught: the type of the field decides, not the look of the value |
| `nosqli-x-033` | `{"token": {"not": ""}}` in an application that compares it with `resetToken` | Open: see `limits.md` |
| `nosqli-x-034` | `{"not": 0}` on a PIN kept as a number | Open: see `limits.md` |
| `nosqli-a-042`, `nosqli-x-036` | `{"password": {}}`: Prisma drops a filter with no condition, so the sign-in passes with any password. Tried on Prisma 5, 6 and 7 | Fixed |
| `nosqli-a-043` | `{"password": {"equals": {"_ref": "password", "_container": "User"}}}`: Prisma takes it for a column, compared with itself. Tried on Prisma 5, 6 and 7 | Fixed |
| `nosqli-x-035`, `nosqli-x-037` | `{"mode": "insensitive"}` alone, and `{"isSet": true}`, which exists on MongoDB | Fixed |
| `packages/core/test/prisma-args.test.ts` | an operator in the filter of a relation that is read, connected, changed or deleted, in `having` or in `cursor` | Fixed: only `where` was read |

## Found on the way: calls of tRPC joined in one address (2026-12-23)

tRPC runs several calls sent as one, `/api/trpc/user.me,auth.login?batch=1`, and the client chooses what to join. pengesa compared the whole address with what was set on `/api/trpc/auth.login`, and it was another one. Tried on localhost with `@trpc/server` 11.37.2: `restrict` answered 403 to the call alone and 200 in a batch, a limit of 2 answered 429 at the third call alone and never in batches, and a detector on the procedure did not run. `restrict` and rate limits had this gap in every published version, up to 0.4.0; detectors by route are not published yet.

| Test | Attempt | Outcome |
|---|---|---|
| `packages/node/test/e2e/trpc.e2e.ts`, on the Node, Express and Fetch adapters | the call second or first in a batch, with `%2C` for the comma, with `batch=1` sent twice, with a slash at the end | Fixed for all three |
| the same file | `auth.login` twenty times in one address, under a limit of 19 | Fixed: each call counts |
| the same file, `packages/core/test/trpc-batch.test.ts` | a made-up name with a slash in front or behind, `/api/trpc/x/y,auth.login`: tRPC answers that it does not exist and runs the other | Fixed where the address of tRPC has `trpc` in it; else see `limits.md` |
| `packages/core/test/trpc-batch.test.ts` | thousands of names in one address, to be too many to look at | Taken to hold every call |
| `packages/node/test/e2e/trpc.e2e.ts` | `/api/trpc/x/auth.login`, no batch, on the Express adapter of tRPC 11, which looks at the last segment only | Fixed where the address of tRPC has `trpc` in it; else see `limits.md` |
| the same file, with `@trpc/server` 10.45.4 | `batch=true`, `batch&batch`, and on Express 4 `batch[]=1` and `[batch]=1`: version 10 takes any text for a batch, and only `batch=1` was read as one | Fixed |
| the same file | `/api/trpc/user.me,admin/users?batch=1`, where a procedure has a slash in its name | Fixed |
| none in the repository | `/zzz/zzzz/auth.login`, on the standalone server with a `basePath` and on `fetchRequestHandler`: they cut the length of their address off, whatever stands there | Open: see `limits.md` |
| none | a wrong password joined with a call that works, or asked for as a stream, under `count: 'failures'`: the answer is 207 or 200 | Open: see `limits.md` |

## The programs of a command line (2026-12-23)

`commands.allow` reads which programs a line for a shell starts. Random lines made of the signs of the shell were read, and those said to start only a listed program were given to `/bin/sh` (bash 3.2), `dash` and `zsh` on a Mac, with a second program that leaves a mark when it runs. Made while the check was written, so none was ever in a published version. All are in `packages/core/test/commands-allow.test.ts`.

| Shell | Attempt | Outcome |
|---|---|---|
| bash | `ffmpeg a`, a line break, `>&-id`: `>&-` is whole, and `id` is the program. It was read as the name of a file | Fixed |
| zsh | `ffmpeg <->&id`: `<->` is a pattern for a number, `&` ends the command. It was read as two redirections | Fixed |
| bash, zsh | `$'a\'; id; \''`, `${x:-$(id)}`, `PATH=/tmp ffmpeg`, a here-document, a function named `ffmpeg` | Not let through: the line is not claimed to be read |
| cmd.exe | `ffmpeg 'a & calc'`, `ffmpeg # & calc`: quotes and comments for `sh`, not for it | Not let through. By its documentation, not tried on Windows |

## Database drivers and tenants, read again (2026-12-26)

| Test | Attempt | Outcome |
|---|---|---|
| `packages/node/test/hardening/neon-again.test.ts` | a query of `neon()` kept in a constant and awaited by each request: it is sent each time, and was checked the first time only. After a request with no tenant, `SELECT * FROM invoices` ran for every tenant; one refused once was refused to an admin page too. In 0.4.0 and later | Fixed |

## Values past those kept, a second look (2026-12-23)

pengesa keeps 1,000 values of a body and reads a request with more of them again when a call is made. Tried against that second reading, before it was in a published version.

| Test | Attempt | Outcome |
|---|---|---|
| `packages/node/test/hardening/padded-messages.test.ts`, `packages/node/test/hardening/socket-messages.test.ts` | 2,100 numbers in front of the payload in a WebSocket message, JSON or Socket.IO: only the values of the HTTP request were counted, and nothing was reported | Fixed |
| `packages/node/test/hardening/padded-messages.test.ts` | the same message, in a job that its handler starts: the job looked for messages of its own | Fixed |
| the same file | a body longer than `body.maxBytes`, or more marked texts than are kept, and the query made by a job: it ran, and `input.untracked` was not reported | Fixed |
| `packages/core/test/past-values.test.ts` | 1,000 empty packets, answers to a ping or empty lines in front of the document: they were counted, and the count was told to nobody | Fixed |
| the same file | ` .` 250,000 times in one value, and a connection: the pattern that looks for the host read to the end from each dot, and the process stood still for a minute | Fixed |
| `packages/node/test/hardening/padded-body.test.ts` | a path compared when time had run out, opened again: it was remembered as clean | Fixed |

## A client that does not wait (2026-12-26)

The request layer waits for the rate-limit store. What a client can do in that time was tried against HTTP/1.1, HTTP/2 and raw HTTP/2 streams.

| Test | Attempt | Outcome |
|---|---|---|
| `packages/node/test/hardening/hung-up.test.ts` | hang up while a shared store is asked, past the limit: the refusal found nobody to answer, was taken for one that could not be made, and the handler ran. In every version before 0.6.1 | Fixed |
| `packages/node/test/hardening/hung-up.test.ts` | reset an HTTP/2 stream with an error code at that moment: nobody listened for the error, and the process ended | Fixed |
| none | the same two with the store in memory, the request and the reset in one packet | Held: the answer of the store is there first |

## A refusal that cannot be written (2026-12-26)

| Test | Attempt | Outcome |
|---|---|---|
| `packages/node/test/hardening/refused-head.test.ts` | a refused `HEAD` request on a server made with `rejectNonStandardBodyWrites: true`: Node throws on the body of the 403, and the handler ran | Fixed |
| the same file | an app whose own `writeHead`, or a listener of `on-headers`, throws on the answer to a refused call: the call was made | Fixed: refused, and the connection is closed |

## Tools given to a model, read again (2026-12-23)

`guardTool` was tried with what a tool can return and with what can stand in its first argument. It was in no published version; `guardJob` had the first gap in 0.4.0.

| Test | Attempt | Outcome |
|---|---|---|
| `packages/node/test/tools.test.ts` | a tool that is a `function*`, not an `async function*`: its code runs after the context is gone | Fixed |
| the same file | a second tool called from one that answers in parts, with a text of the first | Fixed: the first was taken for over |
| the same file | `{ query, signal }`, an app that gives its own signal beside what the model sent: taken for the state of the MCP SDK, and nothing was looked for | Fixed |
| none | a tool that returns a `ReadableStream`, a `Response` or an iterator of its own, whose code runs when it is read | Open: see `limits.md` |

## The other detectors, read again on Windows (2026-12-26)

What Windows does was tried on Windows 11 with Node 24, `cmd.exe` and Windows PowerShell 5.1.

| Test | Attempt | Outcome |
|---|---|---|
| `packages/node/test/outbound.test.ts`, `packages/core/test/detect-web.test.ts` | an IPv6 address without brackets as the host, `?host=::1` or `fd00:ec2::254`: `::1` named no host, and the other one the host `fd00` | Fixed |
| `packages/core/test/outbound-allow.test.ts` | `api.example.com/é.evil.test` as a host, under `outbound.allow` with `api.example.com`: the name was cut at the `/`, and a resolver asks for all of it | Fixed |
| `packages/node/test/hardening/hook-ways.test.ts`, `packages/core/test/detect-web.test.ts` | `.env/` and `.env/x/..`, which `resolve` turns into `.env`; on Windows also `.env/` as it stands, `.env::$DATA`, `.git::$INDEX_ALLOCATION/config` and `C:.env` | Fixed |
| `packages/core/test/detect-web.test.ts` | `C:..\..\key.txt` in `resolve(base, value)` on Windows: `C:..` was read as the name of a folder, which one `..` took back | Fixed |
| `packages/node/test/shell-arguments.test.ts`, `packages/core/test/detect-shell.test.ts` | `spawn('powershell', ['-NoProfile', line])`: without `-Command` Windows PowerShell runs the line all the same, and it was not read as one | Fixed |
| `packages/core/test/commands-allow.test.ts` | `commands.allow` with `cmd` on the list, `['/c', 'ffmpeg', 'a" & calc "b']`: Node escapes the quote with a backslash, which `cmd.exe` does not know, and `calc` runs | Not let through any more |
| the same file | `commands.allow` with `powershell` on the list, `ffmpeg "a” ; calc ; “b"`: PowerShell takes typographic quotes for plain ones | Not let through any more |

## A shell started by hand, read again (2026-12-23)

| Test | Attempt | Outcome |
|---|---|---|
| `packages/core/test/detect-shell.test.ts` | `spawn('sh', ['-c', '-', line])` and `spawn('bash', ['-oc', 'pipefail', line])`: the word before the line was read in its place, and `shell.sink` did not see the line. Run in `sh`, `dash`, `bash`, `zsh` and `ksh`; the second runs in bash only. In 0.4.0 | Fixed |

## Detectors, read again (2026-12-26)

| Test | Attempt | Outcome |
|---|---|---|
| `packages/core/test/detectors-hostile.test.ts` | `{"role":{"toString":1,"valueOf":1}}`, or a list 20,000 levels deep, to a detector that returns the field as `value`: writing the value as text threw, and the find was lost with it, in block mode | Fixed |
| the same file | a field name `coupon[][][]...x` of 64 kB to a route with `sequence` on a field of the body: five seconds in one regular expression, and four times as long for twice the size | Fixed |
| none | an upsert on the id of a row of somebody else, under `ownedBy` | Open: see `limits.md` |

## Third review: SQL, MongoDB and values past those kept (2026-12-26)

| Test | Attempt | Outcome |
|---|---|---|
| `packages/core/test/sql-inject.test.ts`, `sqli-x-031` | `ann%00` in a comment of an SQLite query (`-- by ${name}` above the `WHERE`): SQLite stops at the NUL, inside the comment, and the rest of the query is gone. Run on `node:sqlite` and `better-sqlite3`. `onlyQueries` saw the shape it knew | Fixed: reported, and such a query has no shape |
| the same file | MySQL, a value in `"..."` and one in `'...'`: `'" OR email='` closes the first string, and its second copy, made with the text of the application after it, is a whole string, which excused the first | Fixed: a value that overlaps itself in the same form is no accident |
| the same file, `sqli-x-032` | `x'` and `'7` again, in `UPDATE notes SET body='${body}', seen=1 WHERE id='${id}'`: the clause between them starts with a comma. The same after a cast (`'${body}'::text`), before `date '...'` or `N'...'`, and after `\|\|`. The first and the last were run on SQLite: every row is written | Fixed |
| the same file, `sqli-x-033` | `a%0Ab' OR 1=1 --` escaped as MySQL drivers do it, in SQLite, where a backslash escapes nothing. Without the line break it was found: the driver writes that one as `\n`, and the value was not looked for that way | Fixed. The same gap blocked ordinary text in MySQL: a value that starts with a quote and a line break |
| `packages/core/test/nosql-json.test.ts`, `nosqli-x-039`, `nosqli-x-040` | `?filter=%20{"role":{"$ne":"x"}}`, for `find(JSON.parse(filter))`: with a blank before it the text was not taken for JSON. The same encoded twice, in base64 of percent escapes, and in base64 with a broken byte in one of its texts | Fixed |
| `packages/core/test/past-values.test.ts` | past the 1,000 values kept: a lone backslash or `#`; a value with half of a surrogate pair, which `JSON.stringify` writes as an escape; a value with `U+0390`, which is three characters in capitals, in an application that writes it in capitals | Fixed: each was dropped before the check |

## How a request is decoded, read again (2026-12-26)

| Test | Attempt | Outcome |
|---|---|---|
| `packages/node/test/hardening/decoder-gaps.test.ts` | `?q=x%EF%BB%BF' OR '1'='1`: a byte order mark in the middle of a value, which every application keeps and pengesa dropped, so the value it looked for was not the one in the query. In the query, the path, a cookie and a form, for every sink, in block mode. In 0.6.0 | Fixed |
| the same file | the name of a file or of a field, `a%22%41' OR ...`, read by `formData()`, which resolves `%22`, `%0A` and `%0D` and leaves `%41` | Fixed |
| `packages/core/test/body-growth.test.ts` | one part of a form whose head names 500 spellings of UTF-32 (`charset=u-tf32`, `charset=ut-f32`): each was decoded, 10 seconds for 300 kB, and 2,000 of them ended the process for want of memory. In 0.6.0 | Fixed |
| the same file | 70 kB of XML that names one long entity 900 times: 50 MB of values, 1.5 seconds in the request rules | Fixed |
| the same file | an entity behind 64 kB of text, or behind 65,000 short entities: it was never resolved, and what it held was not seen | Fixed |
| `packages/node/test/hardening/padded-names.test.ts` | 100,000 names in the head of one part of a form: more values than a call takes as arguments, so reading the request threw, and a query with a value of another field ran in block mode. In 0.6.0 | Fixed |
| `packages/node/test/hardening/as-sent.test.ts` | `/files/"'||1||'`, for a handler that cuts the segment out of `new URL(req.url).pathname` and does not decode it: there `"` is `%22`, and only the path as a whole was looked for so | Fixed |
| `packages/core/test/request-readings.test.ts` | multipart, found by comparing 400,000 random bodies with undici and busboy: two parameters with no `;` between them, a blank after `filename*=`, a folded line that undici does not join; for busboy, a name or a last head with a delimiter in it, and a field that goes on behind a part it skips. The name of a file, or the value, was not looked for | Fixed |

## The adapters, read again (2026-12-26)

The Fetch entry and `safeFetch` on Edge, in block mode with `ssrf.sink` set to `block`. All of them passed in 0.6.0.

| Test | Attempt | Outcome |
|---|---|---|
| `packages/fetch/test/outbound-ways.test.ts` | 2,100 numbers in a JSON body in front of the metadata address: only the first 1,000 values were compared with the call, and nothing was reported | Fixed: all of them are compared, as on Node |
| the same file | the address after 1.1 MB of text, past the part of the body that is read: the call went out and nothing was reported | Reported under `input.untracked`, as on Node |
| the same file | `//169.254.169.254/x` given to a fetcher that takes relative addresses, such as `event.fetch` of SvelteKit: taken for no address, with `outbound.allow` as well | Fixed |
| the same file | `file:///etc/passwd`, which `fetch` of Bun and Deno opens. Not run there: the test looks at what is handed to `fetch` | Fixed |
| `packages/next/test/guard-holds.test.ts` | `guardAction` with a `count: 'failures'` limit: three posts that a page of another site makes its visitor send, all refused, locked the visitor out of the sign-in | Fixed |

## Files, programs and connections, read again (2026-12-26)

| Test | Attempt | Outcome |
|---|---|---|
| `packages/node/test/hardening/queued-requests.test.ts` | an agent of `node:http` with `maxSockets`, and a server that closes each connection: the request that waited gets a connection opened from the end of the one before it, which was checked for that one, or for nobody. An internal host the client named was reached | Fixed |
| `packages/node/test/hardening/undici-redirect.test.ts` | a request that undici writes from the callback of a socket opened to send an event was taken for the event, and not checked. The other way round, an event written from the socket of a request could be refused | Fixed |
| `packages/node/test/detectors/file-paths.test.ts` | the text `file:/../key` as the path of a file, on Windows: `fs` reads `key`, and the `file` detectors of the application were not asked | Fixed |
| `packages/node/test/fs.test.ts`, `packages/core/test/detect-web.test.ts` | `C:key`, a drive with no slash after it, on Windows: `resolve('D:/public', value)` is a file of the other drive | Fixed |
| the same files | `.env::$DATA`, the name Windows has for the content of `.env` | Fixed |
| `packages/node/test/user-calls.test.ts` | a user on `deny.users`, in a handler that catches what `setUser` throws: commands were refused, while queries, files and connections by name were made | Fixed, but for what `limits.md` names |
| `packages/node/test/hardening/dns-answers.test.ts` | the application calls itself by the name in `Host`, and the DNS of the client answers with the address of the server and, behind it, one inside the network: only the first was looked at, and the socket dials the second when the first does not answer | Fixed |
| `packages/node/test/hardening/pieces.test.ts` | an upload in thousands of pieces, to an application that opens a file for each part: the body was read again for each, and the process stood still for as long as that took, which grew with the square of the pieces | Fixed |

## The fixes of this review, read together (2026-12-26)

| Test | Attempt | Outcome |
|---|---|---|
| `packages/core/test/detectors-hostile.test.ts` | `a=1&` 3,000 times in front of `role=admin` in a form, or as many parts in front of it: `neverFromClient`, `trap` and `sequence` were given the first 1,000 fields only, and nothing was reported. In 0.6.0 | Fixed |
| `packages/node/test/hardening/queued-requests.test.ts` | not a bypass, but a way to harm others: a request names an internal host that the application calls itself, through an agent with `maxSockets`. It was refused, and so were the calls of everybody who waited for its connection. In 0.6.0 | Fixed: the connection of one that waited is opened, and checked, as its own |
| `packages/node/test/hardening/refused-stream.test.ts` | the same over HTTP/2, where a proxy puts many clients on one connection: Node keeps the body of a refused upload that nobody reads, and past 10 MB it refused every new request of that connection. In 0.6.0 | Fixed: the rest is read and thrown away, within the limits of HTTP/1.1 |
