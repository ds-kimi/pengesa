# Limits

What pengesa does not do, and where the things it does stop working. Each limit of the SQL check below is pinned by a test, so a change in behaviour is noticed. The attempts that led to this list are in [`bypass-log.md`](bypass-log.md).

This file covers the part that exists today: the request context on a Node server and the SQL check for Postgres through `pg`. It grows with every detector.

## Out of scope

- Broken access control and IDOR. A query that is well formed and asks for someone else's row looks like any other query.
- Business logic abuse.
- Volumetric DDoS. The rate limiter runs inside the process it is meant to protect.
- Output encoding for stored XSS.
- Supply-chain attacks and secrets committed to the repository.
- Runtimes where the sink layer cannot run. Edge runtimes get the request layer only.
- An attacker who already runs code in the process. They can unhook everything. Pengesa tries to stop them getting there; it is not a sandbox.

## How the SQL check decides

A query is reported when a value from the current request is found in its text and that value does not stay inside one token: it closes a string, ends a comment, adds an operator, a keyword or a second statement. The limits follow from the three parts of that sentence: "from the current request", "found in its text" and "one token".

## The value has to be found

The check looks for each request value as it was sent and in the forms an application commonly turns it into:

- percent-decoded (repeatedly), unicode-escape and HTML-entity decoded;
- base64 and base64url decoded, when the result is text;
- the string leaves and keys of a value that is itself JSON;
- Unicode NFC and NFKC, runs of whitespace collapsed to one space;
- trimmed, lowercased, uppercased;
- each path segment on its own;
- escaped the usual ways: quotes doubled, quotes and backslashes doubled, a backslash before quotes, a backslash before `%` and `_`.

A value the application changes in another way before the query is not found, and the query passes. Known examples, each with a test in `packages/core/test/bypass/transformed.test.ts`:

| The application... | Example |
|---|---|
| truncates the value | `' OR 1=1 -- and padding` cut to 8 characters |
| splits it and uses one part | `a\|' OR 1=1 --` split on `\|` |
| decodes hex | `27204f5220313d31202d2d` |
| reverses it | `-- 1=1 RO '` |
| removes text from the middle and joins the rest | a filter that deletes `--` from `' O--R 1=1` |
| decrypts or decompresses a field itself | a value inside an encrypted cookie |

A body the server inflates is covered for `gzip`, `deflate` and `br` when the request says so in `Content-Encoding`. A compressed field inside a body is not. A body that names an encoding and cannot be read in full (another encoding, several stacked, or more than the body cap once inflated) counts as input that is not tracked, below.

## The value has to come from the current request

- **Second-order injection.** A value stored by one request and written into a query by a later one has no link to the request that sent it.
- **Job queues and worker threads.** A query that runs in a job has no request around it. The sink does nothing and counts the call; the count is in `hookReport().callsWithoutContext`.
- **Batching across requests.** A batching layer such as DataLoader runs the query in the context of the request that opened the batch. A value from another request in the same batch is not seen. A batch opened by the attacking request is checked.
- **Callbacks registered before the request began** run in the context they were created in.

Timers, `setImmediate`, `process.nextTick`, promises and work done after the response has been sent keep the context and are checked.

## Input that is not tracked

To bound the work per request, pengesa keeps at most 1,000 values per source, 4,000 forms in total, and the first `maxBodyBytes` of the body (1 MB by default). Values longer than 8 kB are looked for as sent, without the transformed forms.

Every value is kept as it was sent before any transformed form is, so padding a request with thousands of fields cannot push an untouched payload out. What can be lost is a transformed form (a double-encoded payload after 4,000 other forms) and anything past the body cap.

A request that went over one of these limits and then runs a query is reported under the rule `input.untracked`. It is `preview`, so it only logs unless the configuration sets it to `block`. Setting it to `block` closes the gap at the price of refusing large legitimate uploads on routes that query the database.

## One token is allowed

A value that the database reads as a single token is never reported, wherever it lands:

- a value of one character, including a lone `'`. It makes the query fail; it cannot make it do something else. A lone backslash is the exception and is reported, because with `standard_conforming_strings` off it swallows the closing quote.
- a value made only of letters, digits and `_`.
- one number, with or without a sign; one operator.

This matters where the application writes a value with no quotes around it. With `ORDER BY ${sort}` the value `password` sorts by another column, and with `WHERE id = ${id}` the value `id` matches every row. Both are one token. Pengesa cannot tell them from the column name or number the developer expected, because the developer's intent is not in the query. Validate such values against a list.

Two tokens are enough to be reported: `1 OR`, `id--`, `1)`.

## Postgres specifics

- **`standard_conforming_strings`.** How a backslash in a plain `'...'` string is read depends on this setting. The automatic `pg` hook and `guard()` learn it from the connection (the server announces it at start and on every change). Until it is known, a query holding a backslash is read both ways and either reading is enough to report.
- **Multi-byte encodings.** The check works on the text of the query as JavaScript holds it. A client encoding in which a byte of a multi-byte character can be `'` or `\` (`SJIS`, `BIG5`, `GBK`: the classic `0xbf27` trick) is not modelled. `pg` always talks `UTF8`, where this cannot happen.
- **Other dialects.** MySQL and SQLite are not covered yet.
- **Other drivers.** Only `pg` (`Client`, `Pool`, and whatever is built on them: Prisma's `pg` adapter, Drizzle, Kysely, Knex, Payload). A driver bundled into the server build is not hooked automatically; the startup line shows `pg: installed, not yet seen` and the fix is `guard()`.

## False positives

The check is built so that a value the application escaped correctly is never reported, whatever it contains; the differential test holds it to that on every payload it has (see [`benchmarks.md`](benchmarks.md)). The cases left:

- **A value that is also a piece of the query the developer wrote.** A request that sends `' --` to a route whose query contains `'a' --` matches the developer's own text. Values of two or three punctuation characters are the practical case.
- **A value with a line break written into a `--` comment.** It ends the comment, and is reported even when what follows happens to be a comment again.
- **An application that lets users write SQL on purpose** (an admin console, a report builder). Add the route to the allow list for `sqli.sink`.

## What blocking means

In block mode the query is not sent. The response is a 403 when nothing has been written yet. Where the response has already started (a server component that streams, a handler that wrote its headers), the status cannot change; the query still does not run.
