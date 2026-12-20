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
| 5 | 4,000 junk parameters before the payload | Forms of the junk filled the per-request cap and the payload never became a candidate | Fixed. Every value is kept as sent before any transformed form is. A transformed payload behind the junk can still be lost: limit, reported as `input.untracked` |
| 6 | Payload after 1,000 parameters, or after 1 MB of body | Past what is captured | Limit. The request is reported as `input.untracked` when it runs a query; set that rule to `block` to refuse it |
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
| 3 | Context | an `http2` server, and a body on it (HTTP/2 has no `Content-Length`) | `http2` servers are hooked like `http` ones, and a body is captured whether or not its length is announced. |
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
| 18 | SQL | `node:sqlite` used without `guard()` | Hooked automatically on Node 26 and later, where loading it prints no warning. |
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
