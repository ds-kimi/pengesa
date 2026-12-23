# Limits

What pengesa does not do, and where the things it does stop working. Each limit of the SQL check below is pinned by a test, so a change in behaviour is noticed. The attempts that led to this list are in [`bypass-log.md`](bypass-log.md).

This file covers what exists today: the request context on a Node server, the SQL check (Postgres through `pg` and postgres.js, MySQL through `mysql2` and `mysql`, SQLite through `better-sqlite3`, `sqlite3`, `node:sqlite` and `@libsql/client`, Neon through `@neondatabase/serverless`), the check of MongoDB filters through `mongodb`, the hooks on `child_process`, on outbound connections and on `fs`, `guardJob()` and `untrusted()` for values that come back from storage, and the detectors for HTML, templates, prototype pollution and JNDI lookups, which no hook calls yet. It grows with every sink.

## Out of scope

The plain attacks, one by one, with what is blocked, reported and silent: [`first-attacks.md`](first-attacks.md).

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
- base64 and base64url decoded, as leniently as `Buffer.from` does it, when some of the result reads as text;
- the string leaves and keys of a value that is itself JSON;
- those inside one another, up to three layers and 64 texts: a cursor that is base64 of JSON, `btoa(encodeURIComponent(text))`;
- Unicode NFC and NFKC, runs of whitespace collapsed to one space;
- trimmed, lowercased, uppercased;
- each path segment on its own, and its pieces of four characters or more for a route such as `/:id.json` or `/:from-:to` (a fixed part that ends in a letter or a digit, `/v:id`, is not told apart);
- as `JSON.stringify` writes it, in a query or a command;
- escaped the usual ways: quotes doubled, quotes and backslashes doubled, a backslash before quotes, a backslash before `%` and `_`.

A value the application changes in another way before the query is not found, and the query passes. Known examples, each with a test in `packages/core/test/bypass/transformed.test.ts`:

| The application... | Example |
|---|---|
| truncates the value | `' OR 1=1 -- and padding` cut to 8 characters |
| splits it and uses one part | `a\|' OR 1=1 --` split on `\|` |
| takes one parameter out of an address: `utm_source` of the `Referer` | `https://a.test/?utm_source=' OR 1=1 --` |
| decodes hex | `27204f5220313d31202d2d` |
| reverses it | `-- 1=1 RO '` |
| removes text from the middle and joins the rest | a filter that deletes `--` from `' O--R 1=1` |
| decodes base64 of three bytes or fewer, or of a short payload hidden among bytes that are not text | `Jz0n`, which is `'='` |
| takes a claim or the `kid` out of a JWT that came in a cookie, a field or a header other than `Authorization` | `eyJ...` |
| decrypts or decompresses a field itself | a value inside an encrypted cookie |

A value over 8,192 characters is looked for as it was sent, trimmed, and unpacked from base64 or JSON when it has at most 65,536; its other decoded forms are not.

A body the server inflates is covered for `gzip`, `deflate`, `br` and, where Node has it (22.15 and later), `zstd` when the request says so in `Content-Encoding`. A compressed field inside a body is not. A body that names an encoding and cannot be read in full (another encoding, several stacked, or more than the body cap once inflated) counts as input that is not tracked, below.

## The value has to come from the current request

On its own, the sink layer knows the values of the request being served and nothing else. Two helpers let the application say what else is client input; where it does not, the cases below get through.

- **Second-order injection.** A value stored by one request and written into a query later, by a job or by another request, has no link to the request that sent it. As written, the reviewer's case gets through: a name stored with a bound insert, then concatenated into a query by a digest job, returns every row (`prod-x-104`). So does the same name shown by a later request (`prod-x-108`). pengesa cannot tell on its own which stored columns a user wrote, so it does not guess. The application says so with `untrusted(value)`. That adds the text of a row, a list of rows, a document or a payload to the current request or job, and every sink then checks it like a value of the request, under the same rules (`prod-x-105`, `prod-x-107`). A detector of the application closes both without marking anything: [`onlyQueries`](guides/detectors.md) on the route or the job finds a query the code does not hold. The value is checked as it was read back, so what storage did to it on the way (truncation, a character set, a normaliser) does not hide it. What it does not cover:
  - **A value used without `untrusted()`.** Same as before: not seen.
  - **A value the application wrote itself and then marked.** A stored SQL fragment, a column name or a file path the application chose is reported when it shapes the call. That is a false positive of the marking, not of the check. Mark the fields users wrote, not whole tables.
  - **More than 1,000 distinct marked texts in one request or job.** The 1,000 most recent are kept and older ones are dropped, so a loop that marks row by row always has its current row checked (`prod-x-111`). One `untrusted()` call over more than 1,000 texts keeps its last 1,000; the attacker's text among the dropped ones is not checked, and the next sink call is reported once under `input.untracked` (`prod-x-113`). Mark rows where they are used, not a whole table at once.
  - **Plain data only.** Arrays and plain objects are walked; a `pg` or libSQL result is read as its `rows`, a `mysql2` `[rows, fields]` pair as its rows (`prod-x-112`), and a row of `mysql` as a plain object. Other class instances inside a marked value are skipped, Mongoose documents and the entities of an ORM included: mark `.lean()` results or `toObject()`. When nothing else was in the value, `onError` is told once.
  - **Leaves only.** Strings, numbers and object keys of arrays and objects are read. Dates, binary data, `Map` and `Set` contents are not, and neither is the content of a value the application parses after marking it (a JSON string it decodes later is looked for decoded too, like a request value; a CSV cell is not).
- **Values the server fetched or kept.** The same holds inside a live request for a value that is not one of its own: an OAuth or OIDC profile, a webhook payload the app pulls, a link preview, a partner API's response, a server-side session or a cache entry. The context is there, so the call is not even counted as unseen. Mark them: `untrusted(await res.json())`, `untrusted(req.session.filter)`. Response bodies are not marked automatically: the app's own API responses are full of SQL-looking text, and reporting them would break D1.
- **Statement caches.** A statement text prepared before its value was marked (an app-level `Map<sql, Statement>`, an ORM cache that skips `prepare`) is not checked again when it is reused.
- **Job queues, cron jobs and other work with no request.** On its own, a sink call there does nothing and is counted in `hookReport().callsWithoutContext`, which `doctor` shows. `guardJob(name, handler)` runs a handler in a context of its own, so the sink checks run in it (`prod-x-106`). A job checks only what was marked `untrusted()` inside it: a job that marks nothing checks nothing. A finding there carries the method `JOB` and the job's name as its path. The allow list does not apply to a job: an entry for its name would also open an HTTP route of the same path. A job always runs in a context of its own, reported under its name. Started while a request is served, it takes that request's values as candidates (`prod-x-109`) but not its allow list, its marks cap or its identity, so name the tenant again inside it (`prod-x-114`, `prod-x-115`). The same holds inside an `upgrade` handler, a WebSocket message, a raw HTTP/2 stream and another job, as long as that one goes on. What arrives after the job started, such as the rest of a body, is not in the job. In a process where pengesa was never installed (a cron script run without `install()` or `--import`), `guardJob()` and `untrusted()` check nothing and say so once on stderr (`prod-x-116`).
- **Worker threads.** A worker is another JavaScript realm with its own copy of every builtin and no request context. Started from a process launched with `node --import` (what `init` writes), it inherits the preload: it runs its own `install()`, its hooks are in place and its context-less calls are counted, in a second runtime whose report is its own. Otherwise none of its builtins are hooked and a call made there with a value the main thread handed it is not seen and not counted (`prod-x-016`). Either way the worker has no request: check the value before it is posted, or run the handler through `guardJob()` and mark it with `untrusted()` inside a worker that has pengesa.
- **Batching across requests.** A batching layer such as DataLoader runs the query in the context of the request that opened the batch. A value from another request in the same batch is not seen. A batch opened by the attacking request is checked.
- **Callbacks registered before the request began** run in the context they were created in.
- **Callbacks of a client pengesa does not hook** (Redis, a message broker, a native module) run where that client calls them, often from a socket another request opened. A call made there is compared with that other request, or not checked. Callbacks and query events of `pg`, `mysql2`, `mysql`, `sqlite3` and postgres.js are tied to their own request; with any other client, `await` a promise instead.

Timers, `setImmediate`, `process.nextTick`, promises and work done after the response has been sent keep the context and are checked. So are the listeners of the request and the response (`data`, `end`, `readable`, `finish`, `close`), requests to an `http2` server (its `request` event and the `stream` event that raw h2 servers and gRPC use, with the stream's own listeners), and the `upgrade`, `connect`, `checkContinue` and `checkExpectation` events of a server.

The request layer looks at a handshake (`upgrade`, `connect`) like at any request: `deny`, `restrict`, rate limits and rules can refuse it, and the answer is written on the socket. After a WebSocket handshake, each message the client sends is read from the socket (text and binary frames, fragments joined, up to the body size cap). The listeners of the read that completes a message run in a context holding the handshake's values and that message, read as an untyped body. A message compressed with `permessage-deflate` is not inflated: the context is marked as holding input pengesa has not seen, and a sink reached from it is reported under `input.untracked`. On a socket upgraded to any other protocol, and on a `connect` tunnel, the socket's listeners keep the handshake's context and its bytes are not read. The user and the tenant named at the handshake, or by the handler of an earlier message, hold for the messages after it: on a socket that serves several tenants, call `setTenant` in each message.

JSON inside a message or a body that is not JSON as a whole is read as well: the packets of Socket.IO (`42["event",{…}]`, an event sent with buffers, a long-polling payload), of SignalR and STOMP, and what stands between the first and the last bracket of any other text. Not seen: a Socket.IO event sent **with a buffer over long polling**, whose text comes in one request and whose handler runs in the next (hand the arguments to `untrusted()`, or allow the `websocket` transport only); packets in another encoding than JSON, such as `socket.io-msgpack-parser`; and, with a library other than `ws`, a message that the library keeps for later and handles while it is in the context of another.

## How a body is read

A client picks the headers, so they are not trusted to say what the body is. A body is read as its content type says, and when it does not parse as that, or the type says nothing (`text/plain`, `application/octet-stream`, an image type, none), it is read every way an application could: as one value, as JSON, as a form, as XML (element text and attributes, character references resolved), and as GraphQL (arguments written in the query text). JSON under a form type is read as both, since `request.json()` does not look at the type. A body with a `Content-Encoding` is read inflated and as sent. Every type and every charset a header lists counts. Text is decoded from UTF-8, UTF-16, UTF-32 (in both byte orders when the name gives none) and UTF-7; when the charset is not an ASCII one the bytes are read as UTF-8 too, as `request.json()` and `request.text()` do. A header sent twice gives every value it was sent with, and trailers count as headers. `Host` and the `X-Forwarded-*` headers also give their parts, since a framework hands over one entry of the list (`req.ip`), the host without its port, or one label of it (`req.subdomains`). The sinks also look for what nobody decoded: a parameter, a cookie or a whole body as it was sent, since Koa hands over the raw cookie and a log keeps `req.url`; and for the names of cookies and headers that are more than a name. A percent escape that is broken is read the way each lenient decoder reads it, next to the raw text. Escapes in a form are bytes of the charset it names. A part of a multipart body is read in its own charset and, when it says so, out of base64; a part that one parser takes for a file and another for a field counts as both. A query that starts at `#` or `;` is read too, since Fastify's router does (`;` before version 5).

- **A form parsed by hand from a body sent as JSON.** `new URLSearchParams(await request.text())` also accepts a body that is valid JSON and holds `&name=value` inside a text. It is read as JSON, so the value is seen only inside that longer text. `request.formData()` refuses such a body.
- **A binary type over a binary start.** Under a type such as `image/png`, a body with a zero or a broken byte is read only when it starts like JSON, XML or a form. An application that parses such a body by hand without looking at the type, and skips what comes first, is not covered.
- **What is in a file.** A file part of a multipart body gives its file name and nothing else. An application that parses an uploaded CSV, spreadsheet or archive and writes a cell into a query unescaped is not seen (`prod-x-042`): the content of an upload is not text the request layer can cut into values without knowing the format, and a 1 MB cap on it would be the first thing padded past.
- **Formats that are not listed** (protobuf, MessagePack, CBOR, YAML, a body the application decrypts) are read as one value at most.

## Input that is not tracked

To bound the work per request, pengesa keeps at most 1,000 values of the body, 8,192 fields of the query and as many cookies (more than fit in the 16 kB Node takes for the head of a request), 4,000 forms in total, and the first `maxBodyBytes` of the body (1 MB by default). When a request has more values or forms than that and a call holds none of those kept, all of them are read again and compared with the call, for queries, commands, paths, connections and compiled code. Values longer than 8 kB are looked for as sent and trimmed, without the other transformed forms, unless blanks alone made them that long. Of a value that is itself JSON, every field is looked for as it is and the first 64 also transformed.

A connection that the application opens during a request and keeps in a pool holds what pengesa knows of that request, its body included, in memory until it closes. Node ties the two together, and work that goes on after the answer still needs those values. It is at most one request for each connection of the pool.

So thousands of values before the payload do not hide it. What still can:

- **Time.** A client could ask for this second look with every request, so it gets 50 ms for one request in all, and 4 ms for each call after the first. A body built to be slow to read (a megabyte of values that each have to be decoded, a form of broken escapes) uses them up, and what was not compared by then is not. On a busy server an ordinary large body can do the same.
- **Size.** Anything past the body cap. A body of more than 2 MB, where `body.maxBytes` lets it in, and the values after the first 300,000, get no second look either.
- **Checks by name.** `nosqli.sink`, on MongoDB and on Prisma filters, compares the names of fields with the 1,000 values kept only, so padding the body still hides an operator from it.
- **Two values that matter only together**, such as a `;` and the word after it, when more than 200 values of the body are found in the same call.

When a call could not be compared with everything the request held, the request is reported under the rule `input.untracked`; for file paths it is not, since a server opens files all the time. It is `preview`, so it only logs unless the configuration sets it to `block`. Setting it to `block` closes the gap at the price of refusing large legitimate uploads on routes that query the database.

## Redirects and wildcards

- **An open redirect** (`?to=https://evil.test` passed to `res.redirect`) is not looked at: no hook reads the answer of the application.
- **`%` and `_` in a `LIKE`** stay inside the string, so `?q=%` lists every row and is not reported. The structure of the query is the one the developer wrote.

## One token is allowed

A value that the database reads as a single token is never reported, wherever it lands:

- a value of one character, including a lone `'`. On its own it makes the query fail. With others it can do more: `'`, `-` and `'` in three strings of one MySQL query make `name = ('...' - '...')`, true for every row. So a value that then stands bare between two strings is reported when another value ends in a quote, also with a blank, a `%` or the separator of a date beside it. So are two values that end and start with a quote and turn the condition between them into text (`SET body='x'' WHERE id=''7'`). Two such values in a list (`VALUES ('x'', ''7')`) are not: they leave one string where there were two, and the same text is an ordinary `x', '7`. A lone backslash is the exception and is reported, because with `standard_conforming_strings` off it swallows the closing quote; so is a lone `#` that starts a MySQL comment, one the application wrote itself (`# note`) included.
- a value made only of letters, digits and `_`.
- one number, with or without a sign; one operator.

This matters where the application writes a value with no quotes around it. With `ORDER BY ${sort}` the value `password` sorts by another column, and with `WHERE id = ${id}` the value `id` matches every row. Both are one token. Pengesa cannot tell them from the column name or number the developer expected, because the developer's intent is not in the query. Validate such values against a list, or say which queries the route runs with [`onlyQueries`](guides/detectors.md): both examples then have a shape that is not on the list.

Two tokens are enough to be reported: `1 OR`, `id--`, `1)`. So are two that are meant: `?ids=1,2,3` in `IN (${ids})` and `?sort=price desc` in `ORDER BY ${sort}` are reported, and refused once `sqli.sink` blocks. The check cannot tell them from `1,(SELECT ...)` by what they are for. Bind the list, and take the order from a list of your own.

## Postgres specifics

- **`standard_conforming_strings`.** How a backslash in a plain `'...'` string is read depends on this setting. The automatic `pg` hook and `guard()` learn it from the connection (the server announces it at start and on every change). Until it is known, a query holding a backslash is read both ways and either reading is enough to report.
- **Multi-byte encodings.** The check works on the text of the query as JavaScript holds it. A client encoding in which a byte of a multi-byte character can be `'` or `\` (`SJIS`, `BIG5`, `GBK`: the classic `0xbf27` trick) is not modelled. `pg` always talks `UTF8`, where this cannot happen.
- **postgres.js.** Every query is checked where it starts, whatever built it: `sql.unsafe()`, a fragment placed in a tagged template, a transaction, a reserved connection. The text of `sql.file()` is read by the driver later and is not checked. The backslash setting is not read from this driver, so a query holding a backslash is always read both ways. Version 4 is hooked automatically on Node 22.12 or later (the driver is an ES module, and its query class is loaded with `require`); on an older Node the startup line says `not on disk` and `guard(sql)` is the way. Version 3 was run through `guard()` only.

## Database drivers

| Driver | Automatic hook | `guard()` takes | Checked |
|---|---|---|---|
| `pg` | `Client`, `Pool`, the same of `pg.native` | a `Pool` or a `Client` | `query`, query objects of `pg-cursor`, `pg-query-stream` and `pg-copy-streams` included |
| postgres.js 3 and 4 | the query class | the `sql` function | every query, those of `sql.batch()` included |
| `mysql2` | `Connection`, `Pool`, `PoolCluster` | a connection or a pool, callback or promise API | `query`, `execute`, `prepare` |
| `mysql` | `Connection` (so pools and clusters too) | a connection, a pool or a cluster | `query` |
| `better-sqlite3` | `Database` | the database | `prepare`, `exec`, `pragma` |
| `sqlite3` | `Database` | the database | `prepare`, `run`, `get`, `all`, `each`, `map`, `exec` |
| `@libsql/client` | the client and transaction classes of every transport (file, HTTP, WebSocket), both builds | a client (and the transactions it opens) | `execute`, `batch`, `executeMultiple`, `migrate` |
| `@neondatabase/serverless` | `Pool`, `Client`, the query promise of `neon()`, both builds | a `Pool` or `Client` (as `pg`), or the `sql` of `neon()` | `query`; `neon()` queries when awaited; `transaction([...])` with `guard()` only |
| `node:sqlite` | `DatabaseSync` | the `DatabaseSync` | `prepare`, `exec` |
| Prisma 5, 6 and 7 | none, except through the driver of an adapter | a `PrismaClient`, or one made with `$extends` | `$queryRaw`, `$queryRawUnsafe`, `$executeRaw`, `$executeRawUnsafe` and TypedSQL; the `where` of calls on models; on MongoDB `$runCommandRaw`, `findRaw` and `aggregateRaw` |
| `mongodb` | `Collection`, `Db`, `MongoClient` | a `MongoClient`, a `Db` or a `Collection` | the filter, pipeline, update and `arrayFilters` of the read, update and delete methods, what `filter()` and `match()` add to a cursor, bulk operations, `db.command()` |

- **Only the text is read.** A value passed as a parameter (`$1`, `?`, a tagged template value, a bound value) is never looked at, whatever it holds. For `mysql2`, `query(sql, values)` fills the `?` on the client; the check reads the text before that. Version 3.27 writes an object value as a string. Older versions expanded it to `key = value` pairs, which let a JSON body rewrite a comparison: that expansion is not seen by the check.
- **ORMs are covered through their driver.** Run against real engines: Drizzle on `better-sqlite3` and on postgres.js (builder queries pass, `sql.raw()` with a request value is blocked), and Prisma 7 with its `pg` adapter (`$queryRawUnsafe` and `$executeRawUnsafe` blocked; `$queryRaw`, model queries and positional parameters pass). `guard(drizzleDb)` guards the client Drizzle holds. Kysely, Knex, TypeORM, Sequelize and Mongoose were not run; they reach the same driver methods, and the hook report says whether a call was seen.
- **Prisma.** `guard(new PrismaClient())` checks the raw queries, whatever engine or adapter is below. `pnpm test:e2e` holds it on Prisma 5, 6 and 7 with SQLite, 6 and 7 with Postgres and 6 with MySQL: every raw function, batches, interactive transactions and extended clients, with the SQL attacks of the corpus. The text compared is the one in Prisma's query log, and the application gets the same results and errors as without it. It covers the client it is given and those `$extends` makes of it, not a second `new PrismaClient()`. Not seen: SQL that a query extension or a `$use` middleware of the application rewrites on its way, unless an adapter sends it through a driver that is hooked. On SQL Server the filters are checked and raw queries are not, and `onError` is told. CockroachDB is read as Postgres, and TypedSQL and the raw commands on MongoDB are read the same way; none of these three was run against a real database (unverified). The `mongo` detectors of the application do not see those commands. Prisma's adapters other than `pg` and `better-sqlite3` were not run.
- **The filters of Prisma.** `guard()` also reads the `where` of every call on a model, those of its relations included, and reports under `nosqli.sink` an operator that the request put on a text field. All three must hold: the operator is in the filter, the request has it under the same field name (`password.not`), and the request has every constant below it. So these are not seen: a field that has another name in the request (`{ token: { not: '' } }` used as `resetToken`); an operator on a number, a date, an enum or JSON, where ranges from clients are ordinary (a PIN kept as a number is not covered); a value the application changed, trimmed or lowercased for example; `data`, `select`, `include`, `orderBy`, `cursor` and `having`. An operator that came inside something named `where`, `filter`, `filters`, `query`, `search`, `criteria`, `conditions`, `AND`, `OR` or `NOT` is reported and never blocked, since an application that names it so lets its clients write filters. One at the top of the body or of the query string is taken for an attack: `where: req.body` cannot be told from a sign-in that passes its two fields. An API whose clients send `{ "name": { "contains": "a" } }` on purpose is refused once the rule blocks, so allow its path.
- **`guard()` patches the class, not the object** (except for Prisma, where it changes the client it is given, and for `pg`, where it patches the pool or client it is given and each client the pool hands out). One call covers every connection of that copy of the driver, which is what a bundled copy needs.
- **`node:sqlite` where Node hides it behind a flag** (22.0 to 22.12, without `--experimental-sqlite`) is not there to be hooked. On the versions of Node 22 that print an experimental warning when it is loaded, pengesa loads it and holds the warning back until the application makes its first query.
- **Two copies of a driver on disk** (an ORM with its own nested copy: Mongoose pins its `mongodb`). For `pg`, `mysql2`, `better-sqlite3` and `mongodb`, every copy found one level below the app's `node_modules`, in pnpm's store there, or beside Mongoose and Prisma's adapters for `pg` and `better-sqlite3` is patched. For `pg` the report says `active (2 copies on disk, 1 seen)` until each has been called (`prod-x-130`, `prod-x-131`). A copy loaded through a path pengesa never resolved is out of reach, and the other drivers (postgres.js, `mysql`, `sqlite3`, `@libsql/client`, `@neondatabase/serverless`) are not scanned for copies: `guard()` is the way.
- **A driver bundled into the server build** is not hooked automatically: the copy on disk is patched and never called. The startup line then shows it as `installed, not yet seen`, and the fix is `guard()`. Drivers that are not on disk share one entry in that line.
- **SQLite statements are checked when they are compiled.** A statement prepared at startup and run during a request is not checked again; its text cannot change and bound values never become SQL. The queries of a `createTagStore()` of `node:sqlite` are checked each time they run. `db.function()`, `loadExtension()`, `backup()` and `explain()` (which runs nothing) are not hooked.
- **MySQL modes per driver.** A `mysql2` connection knows `NO_BACKSLASH_ESCAPES` from the server status and the check follows it. A pool query is checked before a connection is chosen, with what the pool's configuration says, and again by the connection when that one reads backslashes otherwise. `ANSI_QUOTES` is not reported by the server to the driver and is taken as off.
- **MongoDB.** Inserted documents and the replacement of `replaceOne` are not checked. `bulkWrite` operations are walked as one filter, without the documents they store, and a command given to `db.command()` as another. `db.admin()` commands and the projection of a `find` are not checked. The tenant check and the application's detectors see the call that opened a cursor, not a filter given to it later with `filter()`, nor a bulk operation built with `bulk.find()`.
- **Values read back from storage** and marked with `untrusted()`, in a request or in a `guardJob()`, are checked by every hook in this table, under `sqli.sink` and `nosqli.sink`. Each driver is tried with the reviewer's case: in `pnpm test` the two SQLite drivers against real databases and the others at their own boundary (`packages/node/test/hardening/second-order.test.ts`), and in `pnpm test:e2e` `pg`, postgres.js, `mysql2` and `mongodb` against Postgres 17, MySQL 8.4 and MongoDB 8 in Docker.
- **`mysql.raw()` and `queryFormat`.** A raw value given to `query(sql, values)` of `mysql` or `mysql2` is written into the query as it is, so the check then reads the text with its values filled in. It does the same for a connection with a `queryFormat` of the application, which may escape or not. The query shapes of `forge` and `onlyQueries` still come from the text before that. `mysql` also writes an object as `key = value` pairs, which lets a JSON body rewrite a comparison (`password = ?` with `{"password": 1}`): the check does not see it. Set `stringifyObjects: true` on the connection.
- **`mysql` and `sqlite3`.** The classic `mysql` fills `?` on the client like `mysql2`, and the check reads the text before that; it is taken with backslash escapes on, the server default, since the driver does not report `NO_BACKSLASH_ESCAPES`. `sqlite3` statements are checked when a `Database` method receives the SQL; `new sqlite3.Statement(db, sql)` called directly is not hooked. Both run in `pnpm test` (`sqlite3` in process) and `pnpm test:e2e` (`mysql` against MySQL 8.4 with `mysql_native_password`, which the driver needs).
- **`@libsql/client` and `@neondatabase/serverless`.** `@libsql/client` is run in `pnpm test` in local file mode; its HTTP and WebSocket classes are patched the same way but were not run against a server. A Neon proxy cannot run here: `neon()` is tested with a fake fetch endpoint (a blocked query sends nothing) and `Pool` up to the point where it connects, so neither was run against a real Neon or Postgres (unverified). Queries passed to `sql.transaction([...])` of `neon()` are sent without being awaited one by one: they are checked when `sql` went through `guard()`, and not by the automatic hook, which cannot reach that function. `Pool` and `Client` transactions are checked either way.
- **Not hooked at all:** `mariadb`, `@vercel/postgres`, `oracledb`, `tedious` and `mssql`, `@planetscale/database`, `@clickhouse/client`, Prisma without a driver adapter and without `guard()` (its own engine talks to the database), Prisma on SQL Server, Redis clients, and any database reached over HTTP. `doctor` names the SQL ones that `package.json` declares; one that another package brings along is not named. `guard()` takes some of them for `pg` or `mysql2`, since they have a `query()` (a `mariadb` pool, PGlite, Sequelize): that `query()` is checked, nothing else is, and `onError` is told.

## MySQL and SQLite specifics

The tokenizers for both are tested against the engines the same way as the Postgres one (see [`benchmarks.md`](benchmarks.md)). The `mysql2` and `better-sqlite3` hooks call them; `sqli.sink` is one rule for all three dialects and stays `preview`.

- **Values that occur very often in one query.** The first 32 places of each value are always looked at, and 50,000 more for all values together. In one string or comment only the first 256 count, and the ones next to its end, so a long text full of copies does not use them up. A value that fills that many harmless places in hundreds of strings first is not checked in the ones after.
- **Text after a value in a line comment.** A value that ends in a line break, in `-- by ${name} AND owner = 1`, puts the rest of the line back into the query; a value of one token on a new line does the same with itself. Neither is reported.
- **A Postgres `E'...'` string continued on the next line.** In `E'a'⏎'${value}'` the second part also reads backslashes; the check takes it for a plain string.
- **MySQL SQL modes.** Two modes change how a query reads. With `NO_BACKSLASH_ESCAPES` a backslash in a string is an ordinary character; with `ANSI_QUOTES`, `"..."` is a name and not a string. The check takes both from its caller. When it is not told, it assumes the server defaults (backslash escapes, `"` is a string). It does not read the query both ways as it does for Postgres: MySQL drivers escape an apostrophe as `\'`, and the other reading would report every one of them. An application that runs with `NO_BACKSLASH_ESCAPES` and escapes with backslashes is open, and is only seen as such when the mode is passed.
- **Conditional comments.** `/*!50000 ... */` and MariaDB's `/*M! ... */` are read as code whatever the version number says, because the check does not know the server version. A value that turns a comment the developer wrote into one of these is reported even where the server would skip it.
- **Multi-byte encodings.** As for Postgres: a connection character set in which a byte of a multi-byte character can be `'` or `\` (`gbk`, `big5`, `sjis`) is not modelled. `mysql2` uses `utf8mb4` unless told otherwise.
- **SQLite and backslashes.** SQLite has no backslash escape. An application that escapes with backslashes for SQLite is open, and the check reports it for any value with a quote. One value gets through: `''` written as `\'\'` leaves the query with a stray backslash that SQLite rejects. The query fails; it does nothing else.

## Shell commands

A command line is reported when a request value is found in it and is more than one piece of text to the shell: it holds an operator, a quote, an expansion, a glob, or whitespace outside quotes.

- **One plain word is allowed in a command line.** `--output=/etc/cron.d/x` is one word to the shell. An option smuggled in where a file name was expected, or a whole command name taken from the request, is not found in a line run by a shell. Pass arguments as an array (`execFile`, `spawn` without `shell`) and put `--` before values.
- **Arguments passed as an array** are checked for one thing: a request value that is a whole argument, starts with `-`, and has no `--` before it, which the program reads as an option (`git clone` with `--upload-pack=...`, `tar` with `--checkpoint-action=...`). A negative number is left alone. An option the application glued together itself (`'--depth=' + value`) is not the value and is not looked at, and neither is what a program does with an ordinary argument: `curl` given a `file://` URL, `ssh` given a host name, `find` given a path.
- **A value split into arguments.** When the application splits a value on spaces and passes the pieces (`spawn('convert', value.split(' '))`), the pieces are matched as a run, up to 64 words. Split another way, they are not the value.
- **A shell started by hand** (`spawn('sh', ['-c', line])`, also `bash`, `zsh`, `cmd /c`, `powershell -Command`) has its line checked like `exec`, and so has a shell started through another program (`env sh -c line`, `sudo`, `nice`, `docker exec ... sh -c line`), `su -c line`, the command of `ssh host command`, which the other machine gives to a shell, and `spawn(line, null, { shell: true })`. Other programs that start a shell for their argument (`watch`, `script -c`, `flock -c`, `find -exec sh`) are not known.
- **Code given to another interpreter.** A program that runs its argument as code in a language of its own (`node -e`, `python -c`, `perl -e`, `awk`, `sed`, `xargs`) is not checked (`prod-x-046`): a value that breaks out of a JavaScript string is one plain argument to the operating system, and telling it from data would take a tokenizer per language. Do not build code from request values; pass them as arguments or through the environment.
- **What is hooked:** `exec`, `execSync`, `execFile`, `execFileSync`, `spawn`, `spawnSync` and the promise forms of `util.promisify`. `fork` starts a Node module and is not, nor is `process.execve`, nor the `spawn` method of a `ChildProcess` the application builds itself. A program the request names whole (`spawn(value)`) is not reported either. A worker thread, `process.binding` and native add-ons are out of reach.
- **POSIX `sh` only.** `cmd.exe` and PowerShell read `%VAR%`, `^` and `&` their own way; that syntax is not modelled.
- **Here-documents and `eval`.** A value inside a here-document, or in a string that the command itself evaluates again (`sh -c "$x"`, `eval`, `xargs sh -c`), is read at the outer level only.
- **A value of one character** is not matched on its own, so `*` or `;` alone gets through, as it does for SQL. An operator (`;`, `&`, `|`, `<`, `>`, a backtick, a line break) with a second value right after it is reported: `;` and `reboot` start a program together, also where the application puts the second in quotes.
- **Reported although harmless:** a value that ends in a backslash, escaped as `\\` inside double quotes; a `#` in the middle of a word; a lone `$` or `\` inside double quotes. A value in single quotes, with `'` written as `'\''` or `'"'"'`, is never reported, nor is one whose special character comes first and has a backslash before it.

## JavaScript code

Code about to be compiled (`Function`, `vm`, and `eval` when opted in) is reported when a request value is found in it and is more than data there: it leaves the string, template text, comment or regular expression it was put in, or adds tokens of its own. A value inside one string, or a number, signed or not, passes. Node only.

- **One plain word is allowed.** `return ${name}` with `name=process` compiles a reference to `process`; one identifier is one token, and is not found (`code-a-042`). Do not build code from request values; pass them as arguments of the compiled function.
- **A value the application rewrote.** Escaping quotes without escaping backslashes turns `\'` into `\\'`, which closes the string; the text in the code is no longer the value sent, and it is not found (`code-x-001`).
- **Direct `eval` cannot be hooked.** `eval(code)` written in the application is a direct eval only when `eval` is the original function; replacing it changes what every direct eval sees (its local scope, `eval('require')` in CommonJS). So `eval` is left alone unless `install(config, { hooks: { eval: true } })`, which makes every `eval` call indirect and checks it.
- **What is hooked:** `Function` (also reached as `fn.constructor`, through `Function.prototype.constructor`), `vm.Script`, `vm.createScript`, `vm.runInContext`, `vm.runInNewContext`, `vm.runInThisContext` and `vm.compileFunction`, and the constructors of async and generator functions. Not hooked: `vm.SourceTextModule`, `import()` of a `data:` URL, `setTimeout` with a string, worker threads given code with `eval: true`.
- **The tokenizer reads ECMAScript, not every dialect.** A `/` after `}` is read as the start of a regular expression, and one after the `)` of `if (...)` as a division; HTML-like comments (`<!--`) and JSX are not modelled. A misread moves where a literal ends, so a value next to such syntax may be reported or missed.
- **Outside a request nothing is checked or counted.** Validators and template engines compile code at start-up; those calls are not counted as calls without a context.
- **The hook can be left out:** `install(config, { hooks: { code: false } })`.

## File paths

A path is reported when a request value holds `..` segments that climb above the directory it starts in, and the path either still holds the value or holds where the climb leads, on segment boundaries, followed by at most two names the application added (which is how `path.join(base, value, 'file')` or `path.resolve` leaves it) or by an ending that starts with `.`, `-` or `_` (`join(base, value + '.json')`). A value that climbs and names nothing where it arrives (`../..`, `x/../../..`) leaves nothing to find: it is reported when it climbs at least twice and the path holds no `..`, that is, the climb was applied (`prod-x-117`). It is also reported when the value is an absolute path and the path is that value once both are normalised (`/etc//passwd`, `/x/../etc/passwd`), give or take a suffix without a separator.

- **One `..` alone, and more than two names after the climb.** A value of a single `..` is not reported when the path is normalised: `?q=..` is too common a stray value. It is reported when a second value is the end of the path, as in `join(base, folder, file)` with `..` and `report.pdf`; not when the application adds an ending to that name, nor when the name is a segment of the address and the `..` is not. A climb followed by three or more names the application added (`join(base, value, user, year, 'x')`) is not found once `join` applied it. A value of `../..` that has nothing to do with the file is reported on every file call of that request; the rule is `preview` for this reason.
- **A value the application rewrote.** `....//` that becomes `../` after the application strips `../` once is not found: the value sent and the text in the path differ. This is the general limit on transformed input.
- **Files of secrets by name.** `/file?name=.env` climbs nowhere, so it is reported for the name alone: when the file is `.env`, `.env.<something>`, a private key (`id_rsa`, `id_ed25519` and their kind), `.npmrc`, `.git/config` or `.aws/credentials`, and a request value ends with that name. `.env.example`, `.sample`, `.template`, `.dist` and `.defaults` are left alone. Any other name in the folder (`users.db`, `server.key`) is not known to be a secret: keep a list of the names a route may serve.
- **Absolute directories.** A request value that names only a directory above the file (`/usr`) is ignored, so that a request for the URL `/usr` does not make every read under `/usr` suspect. An application that lists a directory the request names in full is seen only when the value reaches the last segment.
- **Braces in a glob pattern.** `fs.glob` reads `{..,x}/key*` as `../key*` too; the check reads a pattern as a path, so a climb inside braces is not found. Do not take patterns from a request.
- **Symbolic links and Windows short names** are resolved by the file system, after the check.
- **What is hooked:** in `fs`, their `Sync` forms and `fs/promises`: `readFile`, `writeFile`, `appendFile`, `open` (and so every `FileHandle`), `readdir`, `opendir`, `unlink`, `rm`, `rmdir`, `mkdir`, `mkdtemp`, `truncate`, `rename`, `copyFile`, `cp`, `symlink`, `link`, `chmod`, `chown`, `utimes` and their `l` forms, plus `createReadStream`, `createWriteStream` and `openAsBlob`, and `respondWithFile` of an HTTP/2 stream. A path given as a `Buffer`, a typed array or a `file:` URL is read like a string. Not hooked: `stat`, `lstat`, `access`, `exists`, `realpath`, `watch`, `process.loadEnvFile`, the `cwd` of a command, the path a server listens on, and a file that a native module opens (the name of a SQLite database). The first ones are the calls a framework makes most, and what a traversal learns from them is whether a file exists and how large it is (`prod-x-051`).
- **The path of the request URL does not count as an absolute path.** Every request has one, and it starts with `/`. A server that reads the file the URL path names from the root of the disk is not seen; a URL path with `..` in it is looked at like any other value, and so is a single segment with encoded slashes (`/files/%2Fetc%2Fpasswd`).
- **A module that kept its own reference.** `const { readFile } = require('fs')` evaluated before pengesa was installed holds the original function. Installing from `instrumentation.ts`, or first thing in the entry file, comes before application code. The same goes for `child_process` (`prod-x-047`) and `vm`. In CommonJS files that were loaded before, this is found by the way they are written, and the start-up line and `doctor` name them; in a module loaded with `import`, `const read = promisify(fs.readFile)` at the top is not found (a named import is, and is hooked). With a preload file neither can happen.
- **The hook is a preview.** It can be left out: `install(config, { hooks: { fs: false } })`.

## MongoDB filters

A filter is reported when it holds an operator (`$ne`, `$gt`, `$where`...) that a request field carries in its name (`password[$ne]`, `{"password":{"$ne":...}}`) and every constant under that operator is a value of the request. It is also reported when a request value with syntax of its own sits inside the JavaScript of `$where`, `$function` or `$accumulator`.

- **Operators the application adds itself** around a request value (`{ name: { $regex: value } }`) are the developer's. A request value that is a dangerous regular expression is not found.
- **A comparison sent as a value.** With `{ [field]: { [op]: value } }` and all three from the request, `$ne` as `op` is taken for the choice of a filter form, which the application allowed by writing it. Compare `op` with a list. An operator in the place of `field` (`$where`, `$expr`, `$comment`, `$or`...) is reported.
- **Values the application changes** before the query (a number rounded, a string cut) no longer match the request, and the operator is then taken as the developer's.
- **Values a schema casts** are compared by what they became: `1.0` sent and `1` in the filter, a date in text and a `Date`, 24 hex digits and an `ObjectId`, `yes` and `true`, a text without its case and the blanks around it, and the numbers of BSON. A value converted to anything else (a date in a format `Date.parse` does not read the same way, a class of the application) makes the operand the application's, even under an operator the request named. A `Date` no request value stands for stays the application's: a session store compares with one on each request.
- **An operator with no constant under it** (`{ $ne: null }`, `{ $in: [] }`) is reported whenever the request names that operator, whoever wrote it. A route whose own filter has `deletedAt: { $ne: null }` and whose client sends a field named `...[$ne]` is blocked: the request is an injection attempt by its shape, though not a working one.
- **Other document databases** (CouchDB, DynamoDB, Firestore) have their own operators; only MongoDB's are known.

## Outbound requests

A connection is reported when it goes to an address that is not public (loopback, private, link-local, a cloud metadata service, an internal name) and a request value names the host. Addresses are read in every spelling a resolver accepts: one decimal number, octal and hexadecimal parts, IPv4-mapped and NAT64 IPv6, and URLs the way the URL parser reads them (`http:10.0.0.5`, `http:///10.0.0.5`, characters that it drops or maps). The Azure platform address `168.63.129.16` counts as a metadata service.

The check runs where the connection is dialled, in `net.Socket.prototype.connect`, with the address the name resolved to. It covers `http`, `https`, `fetch`, and any client library built on Node sockets.

- **Internal hosts the request does not name** are never reported: an application talks to its own database and services all day. Resolution is not touched for them either.
- **A value that says its port names that port only.** `http://10.0.0.5:8080/` in a request has no say in a connection to `10.0.0.5:5432`. A URL with no port names the ports of the web (80 and 443, either one, since applications turn `http:` into `https:`; in a header, only the port of its scheme). An application that takes the host out of such a URL and dials another port is not seen; a bare host name names every port. Without this, the `Host` header of a request to `localhost:3000` would make the application's own connection to a database on `localhost` look chosen by the client.
- **The application calling itself** is let through: a connection to the port the request came in on, on the same address or on loopback, when the only values that name it are the headers that name the site in every request (`Host`, `X-Forwarded-Host`, `Origin`, `Referer`). A forged `Host` that points at another port or another machine is reported like any other value, and so is a URL in the query or the body that points back at the application. What this lets through: a client that reaches the server directly can put the server's own address in `Host`, and an application that fetches a URL built from that header then calls itself, routes meant for local callers included.
- **A host put together from several values** (`http://${a}.${b}/` with `127.0` and `0.1`) is not found: neither value is the host. One that ends the host and starts with a dot (`.internal.example`) is.
- **Headers that describe the client** are never taken to name a target: `X-Forwarded-For`, `X-Real-IP`, `Forwarded`, `CF-Connecting-IP`, `True-Client-IP` and their kin. A proxy on the same machine, and Next.js itself, write the client address there, and a client on loopback would otherwise claim every connection to loopback. An application that dials the address in one of these headers is not seen.
- **Names** are checked on the address they resolve to for this connection, by wrapping the resolver of that one connection. A name that gives a public address to a validation step and a private one to the connection is refused at the connection. The request layer, which sees only text, still reads such a URL as harmless. An application that resolves the name itself (`dns.lookup`, `dns.resolve`, a `dns.Resolver` of its own, their promise forms) and dials the address is followed: what a name from the request resolved to counts as chosen by the request, the hosts of its `MX`, `SRV`, `NS` and `CNAME` records included. Names in `NAPTR`, `PTR` and `TXT` records are not. A resolver that does not go through `node:dns` (DNS over HTTPS, a resolver library with its own sockets) is not followed.
- **Sockets that are already open.** A request sent on a kept-alive socket opens no connection. Requests made with `node:http`, `node:https` and `fetch` (undici, the bundled one or the package) are checked again when they are about to be written, through Node's diagnostics channels. On Node before 22.12 the check for `node:http` comes after the request is written: the response is never delivered, but the request has left. Other clients that keep sockets open (a database driver's HTTP mode, a gRPC channel, HTTP/2 sessions) are checked when they connect, not per request.
- **Redirects** are followed hop by hop for the same two clients: when a host the request chose answers with a redirect, the host it points to counts as chosen by the request too, and so on down the chain. A redirect that a client follows without going through those channels (HTTP/2, a library with its own HTTP parser) is a new connection to a host no request value names, and is not seen. A redirect by other means (an HTML `meta` refresh, a URL inside a JSON reply that the application then fetches) is not a redirect to this check.
- **Redirects and resolved addresses** are remembered up to 4,096 of each for one request. What a request leads to after that is not held to be its choice.
- **A host the request gives in part.** A value that starts with a dot and ends the host is found (`'http://example.com' + '.evil.test'`). Any other part of a name is not: `` `http://img-${value}/` `` with `x.evil.test`, or one number of an address.
- **Outbound proxies.** With `HTTP_PROXY` or a proxy agent, the connection that is dialled goes to the proxy, and the host the request named is resolved by the proxy. The check sees the proxy's address, not the target's (`prod-x-067`), and a proxy at a private address does not count against the public host a client names. Not modelled: put the allow list of targets on the proxy.
- **UDP, QUIC, Unix sockets and DNS lookups on their own** are not connections to this hook: only TCP is watched. A datagram sent with `node:dgram` to a host the request named goes out (`prod-x-066`).
- **Internal names** are recognised by their suffix (`.internal`, `.local`, `.svc`, `.corp`...). A private zone under a public suffix is a public name until it resolves; then its address decides.

## HTML responses

No hook writes responses through this check yet; it is what a `guard` helper and the replay suite call. HTML is reported when a request value is found in it and adds markup, leaves an attribute value, sits in an event handler or `srcdoc`, starts a `javascript:` URL, or writes CSS in a `style` attribute.

- **Inside `<script>`.** A value that stays within a script block is not reported. Frameworks put request data into inline scripts as JSON on every page, and telling a string that was broken out of from one that was not needs a JavaScript parser. `';alert(1);//` in `var q = '...'` gets through.
- **Stored XSS** has no request to match. `untrusted()` would give it one, but no hook writes responses through this check.
- **DOM XSS** happens in the browser and never passes the server.

## Templates, prototype pollution, JNDI

- **Templates.** A template source is reported when a request value brings one of the common delimiters into it (`{{`, `{%`, `<%`, `${`, `#{`...), a Velocity or FreeMarker directive (`#set(`, `<#assign`) or Razor's `@(`. Smarty's `{php}` and other engines with single-brace or word delimiters are not known, and neither is Pug's line syntax, where a line break followed by `-` is code. A value passed to a template as data is never reported, whatever it holds: only a value that becomes part of the source is.
- **Prototype pollution.** The request layer reads field names; `__proto__` in the content of a field is text. A path handed to a deep set from the content of a field (`?path=__proto__.x`, a JSON pointer, a base64 or twice-encoded path) is found at the sink only. On a Node server a name in the body is not looked at (see [below](#rules-for-known-vulnerabilities-protocol-abuse-and-probes)), so `{"__proto__": ...}` in JSON is reported by nothing.
- **JNDI.** Lookups hidden in `${lower:}`, `${upper:}`, `${base64:}` and default values (`${env:X:-j}`) are unwrapped, eight levels deep. Letters produced another way (`${date:'j'}`) are not.

## Rules for known vulnerabilities, protocol abuse and probes

These rules look at the request alone. All of them are `preview`.

- **Body rules do not run on every server.** The hook at HTTP dispatch, which is what Express, Fastify, Koa and plain Node servers have, runs the rules that need only the request line and headers: there `cve.2025-55182` and the body half of the value rules do not run. The same holds for Next.js on a Node server, where dispatch has already looked at the request. They run where dispatch does not: `withPengesa` on Edge, the Fetch entry, a guard on a platform whose server cannot be hooked. The scanner for CVE-2025-55182 can be fed a body stream chunk by chunk (`flightScanner` in `packages/rules`); that wiring is not done.
- **Installed versions.** `rulesFor({ next, reactServerDom })` leaves out the rule of a vulnerability the installed version has fixed and widens two rules on a version known to be vulnerable. `register()` from `pengesa/next` reads the version of `next`; the version of React's server runtime is not readable (Next vendors it without one) and stays unknown. On Edge nothing is read: pass `versions` to `withPengesa`, or every CVE rule runs in its "any version" form. A version rewritten by hand in `node_modules` is believed.
- **CVE-2025-55182 is matched by the shape of the public exploits**: a Flight reference (`"$1:..."`) with `__proto__`, `constructor` or `prototype` in its path. An exploit that reaches code without one of these names is not seen. JSON escapes, form encoding and UTF-16 parts are read as the decoder reads them; a part in another character set that busboy accepts is not.
- **A reply too large to inspect.** The rule sees the body up to the inspection limit (`maxBodyBytes`). Past it, it reports the request only when the installed version is known to be vulnerable; padding the body is the known way around inspection limits, and on an unknown version every large upload would be reported. The stream scanner has no limit.
- **CVE-2025-29927 without the version.** On Next 14 and 15 the header is an attack at five repeats of one name, and that is always reported. On Next 12 and 13 a single name is enough, and a single name is also what Next itself sends when middleware fetches its own origin. That case is reported only when the version is known to be 13 or older.
- **CVE-2026-29057** is flagged by the advisory's own workaround, a chunked `DELETE` or `OPTIONS`. That is legal HTTP, and the bug needs a rewrite to an external server, so this rule is a signal and not a candidate for blocking.
- **CVE-2025-55183** (source disclosure) has no rule: its public request has not been reduced to a shape that legitimate server action calls do not also have.
- **Framework-internal headers.** A platform that sets `x-invoke-*` or `x-matched-path` on its own hop to the application will see `protocol.internal-header` on every request; that is why it stays `preview` until measured.
- **Method overrides** are reported when they are not on a `POST` or ask for an odd method. An override on a `POST` to a plain method is what form libraries send and is never reported, whatever it does to the application's own checks. A `_method` field in a body is not looked at.
- **NUL characters.** Query values are decoded once, as a server decodes them: `%2500` in a query is found only when it is in the path. Text that mentions `%00` would be reported otherwise.
- **Oversized headers.** One header over 4,096 characters, or over 100 different headers. `cookie`, `authorization`, `referer` and Next's router state are exempt because honest ones are long, so padding hidden there is not seen; Node's own limit of 16 kB for all headers is the backstop.
- **Probe paths are lists.** A scanner that asks for a file not on them is not seen, and a path under a headless CMS that the application really serves (`/wp-json/`, `/wp-content/uploads/`) is left out on purpose. Any `.php` address is not a probe by itself.
- **Scanner user agents** are what the client says. A tool told to send a browser's user agent is not seen.

## Rate limits and path patterns

- **A path pattern ignores case.** Express routes `/LOGIN` to the handler of `/login`, so a limit or an allow-list entry that told them apart could be walked around. On a router that does tell them apart (Fastify, Hono, Next.js), the two spellings share one count and one rule, and an `allow` entry for `/health` also covers `/HEALTH`, which `/:slug` may answer there. Give an entry the `rules` it is for.
- **An IPv6 client is counted by its /64.** A subscriber is handed at least that much and can send every request from a new address inside it. Clients behind one /64 (a mobile carrier's gateway, an office) share a count, as clients behind one IPv4 address do. A client with a /48 or a /56 has 65,536 or 256 times the limit.
- **The limit follows the address pengesa was told to trust** (D6 in [`design.md`](design.md)): forged `X-Forwarded-For`, `X-Real-IP`, `Forwarded`, `CF-Connecting-IP` and `True-Client-IP` headers change nothing unless `trustProxy` says a proxy writes them, and then only the entries the trusted proxies added count.

- **`count: 'failures'` counts answers.** Attempts sent at the same moment are all let in before the first one has failed; the limit holds from the next one on. Add a limit that counts every request next to it.
- **The time budget is for the request layer only.** After `timeBudgetMs` (20 ms) the rules that are left are skipped, and the event says `timedOut` if another rule found something; when none did, there is no event: `doctor` says in how many requests it happened. A busy machine gets there, and so can a client that sends a large body where body rules run. Deny lists, `restrict`, rate limits and every sink check are outside the budget.

## Per-route address restriction

- **`restrict` checks the address pengesa was told to trust.** With `trustProxy` off behind a proxy every client has the proxy's address: a list that holds it lets everyone in, one that does not refuses everyone. pengesa warns at startup and in `doctor`.
- **A request without a known address is not refused** by `restrict`: nothing proves it comes from outside. A TCP connection always has one; it can be missing on Edge without `clientIp`, and it is behind a proxy that connects over a Unix socket while `trustProxy` is off. Rate limits count nothing for such a request either.
- **A path is matched in every reading a router may take**: decoded with `..` resolved, split before it is decoded (`/admin/a%2Fb` is two segments to Express), and cut at `;`. `restrict` and rate limits apply when one reading matches, an `allow` entry only when all do. An entry does not open its path written with needless escapes or a doubled slash (`/%68ealth`, `//health`), which a router can give to another route. A second address the framework gives the same page is not known: add it to the list. With `i18n` in `next.config`, `/admin` is also served at `/en/admin`, the default language included: `restrict` needs `/admin` and `/*/admin`.
- **It is a request-layer check.** It does not replace authentication on the restricted routes.

## User-agent deny list

- **A user agent is whatever the client writes.** `deny.userAgents` stops crawlers that announce themselves; a crawler sending a browser's user agent passes. It is a list you opt into, not bot detection: no reputation, no fingerprinting.
- **Groups are substrings of the crawler's token**, kept short so new versions match (`GPTBot/1.3`). A browser or app user agent that happened to contain one would be refused; the benign corpus holds 30+ real browser and in-app user agents that match no group.
- **`Google-Extended` and `Applebot-Extended` are robots.txt tokens**, not user agents those companies send; they stay in the group for crawlers that copy them, and `robots.txt` is the way to opt out of them.
- **`/robots.txt` and `/.well-known/*` are never refused**, so a crawler can still read that it is not welcome.

## Attack waves

`wave.scan` counts probe findings per address in one process. Behind several
instances each sees part of a scan, so a scan spread over enough instances
never crosses the threshold, and a block from `waves.block` holds only where
the wave was seen. Only the 10,000 most recently seen addresses are kept; a
scan from more rotating addresses than that is not summarised. An address
behind a proxy needs `trustProxy`, as for every address rule.

## Outbound allow list

- **Checked within a request or a job.** A connection opened at start-up, by a timer or by a queue consumer outside `guardJob()` is noted for `doctor` but neither reported nor refused: there is no request to report it for.
- **The name dialled is what is matched.** A client that resolves the name itself and dials the address is matched by the address, so list the address too. A proxy is the host dialled: behind `HTTP_PROXY`, only the proxy is checked.
- **A pooled connection is checked when it opens.** A keep-alive socket opened outside a request is reused without a check.
- **Unix sockets and pipes are not checked**; they lead nowhere on the network.
- **`doctor` keeps the first 200 hosts** the process connected to, per process.

## Routes inventory

- **Node HTTP/1 servers only.** HTTP/2 (compatibility servers and raw streams, gRPC), WebSocket messages and jobs are not recorded.
- **Recorded when the response finishes.** A request whose connection drops first is not counted.
- **Id folding is a guess.** Digits, UUIDs, hex strings of 8 or more characters holding both digits and letters, runs of 16 or more characters with two digits or more (tokens, cuids), addresses and segments of more than 64 characters become `:id`. A slug or a name stays as sent, so `/posts/my-title` is its own route until 500 routes are kept; then a new route takes the place of a path that only answered 4xx.
- **A name can be a value.** A parameter or key that does not look like a name in a program (`ann@example.com`, more than 64 characters) is kept as `:name`. One that does, such as a user name used as a key, is kept as it is.
- **A query with a name the client sent is not listed** (`ORDER BY` a column from the request, also when it was sent as `-name` or in a list), and a host with a part from the request reads `(chosen by the request)`. The route then says that queries are missing. A request that happens to send the name of a table does the same to that one request, unless the query is listed already. A name is known when it was sent as it is, percent-encoded, in its quotes or as a key no program would choose (`ann@example.com`); a name sent as a key that looks like a program's (`{ "acme": 1 }`) or in a header every browser sends (`Referer`, `Origin`) is not, and is listed. A name that is only made with a part from the request, such as `orders_acme` for the tenant `acme`, is not known for one, and is listed.
- **JSON bodies only**, read from what was captured (up to `maxBodyBytes`); a cut body adds no keys. Form bodies add nothing; their names show only through query parameters.
- **Per process**, and only kept where a status file is written. Several processes that share the file replace each other's.

## Tenant isolation

- **Checked only where `setTenant` was called**, through a hooked driver, and only for the tables `tenant` names. A query from an ORM's own connection that pengesa does not hook is not seen.
- **What is read:** the `AND` chain at the top of `WHERE` and of each `ON`, through parentheses that wrap a whole term. The `ON` of an outer join counts for the table it removes rows of: `a LEFT JOIN b ON a.tenant_id = $1` returns every row of `a`. A test is `column = value` in either order, with an optional `::type` cast and brackets around the value (`($1)::uuid`), written with `=`, `==` or `<=>`; `IN`, `= ANY(...)`, `LIKE`, `<>` or a function around the column do not count. An unqualified column counts only when the statement names one table; with a join, qualify it (`i.tenant_id`). Names are compared without case, quoted or not.
- **Unsure is never refused.** A column compared with a call (`tenant_id = CAST($1 AS uuid)`, `= current_setting('app.tenant')`), a column name bound with `??`, subqueries, CTEs, `UNION`/`INTERSECT`/`EXCEPT`, a top-level `OR` or MySQL `XOR` (`tenant_id = $1 AND a OR b` has one: `AND` binds tighter), a table in brackets (`FROM (a JOIN b ON ...)`), a `MERGE`, an `INSERT` with no column list, `INSERT ... SELECT`, a cell computed by an expression, and a parameter with no bound value are reported with `unsure` and run.
- **Other statements are not read:** `TABLE invoices`, `TRUNCATE`, `COPY`, `EXPLAIN ANALYZE`, `CALL`, `CREATE TABLE ... AS`, `DECLARE ... CURSOR`, and a table name bound with `??`.
- **Values written are not checked.** `UPDATE invoices SET tenant_id = 'other' WHERE tenant_id = 'mine'` moves rows to another tenant and passes; so does `ON CONFLICT DO UPDATE SET` on the column. MySQL's `INSERT ... SET` is unsure.
- **Prepared statements in SQLite.** `better-sqlite3` and `node:sqlite` are checked when a statement is compiled, before its values are bound, so a parameter on the tenant column is accepted without comparing its value; a literal is compared. `mysql2`'s `prepare` is the same; `query` and `execute` are compared.
- **postgres.js fragments.** A query built with fragments or helpers (`sql(object)`, `sql.unsafe` inside a template) has its parameters renumbered by the driver; its values are then not compared, as for a prepared statement.
- **`withoutTenant` covers what runs inside it.** Lazy query builders (postgres.js, Drizzle) send the query when awaited: await them inside the callback.
- **MongoDB:** inserts, `bulkWrite` and change streams are not checked; an `aggregate` is read by its first `$match` only.
- **The tenant is a string.** A number set with `setTenant(42)` matches `42` and `'42'`; an `ObjectId`, a `UUID` or a `Long` in a MongoDB filter matches the text it prints. `setTenant` itself does nothing with an `ObjectId`, and reports it once to `onError`: give it the text.

## Detectors of the application

[Detectors](guides/detectors.md) close limits that the built-in rules leave open, on the routes that name them and nowhere else. Tested through a real server, with the same code left open beside it (`packages/node/test/detectors/limits.test.ts`): `prod-x-104` and `prod-x-108` (a stored value), `sqli-x-011` (a condition sent in three parts) and the two one-token cases with `onlyQueries`; `ssrf-x-019` (a host sent in two parts) with `onlyHosts`. The limits stay for every route without a detector. What a detector does not do:

- **A `check` that throws lets the call through.** One that a client can make throw is a hole for that request. One that worked at least once stays on for the others; one that failed its first twenty times is switched off and tried again once a minute.
- **A shape is not the whole query.** `onlyQueries` does not see a longer list of values, more rows in an insert, an added comment, or an attack that writes the rest of the query again and comments out the original. Ten of 572 blocked bypass attempts keep the shape of the query they attack; `sqli.sink` stops those when their value is in the request. A changed value is not seen either: that is what `ownedBy` is for.
- **`ownedBy` reads what the tenant check reads**, and shares [its limits](#tenant-isolation): an update that gives a row to somebody else passes, and a subquery is only reported. It needs the column on the table itself.
- **Values the driver does not pass along.** After `prepare` of `mysql2`, and after `.bind()` of `better-sqlite3`, `call.values` is undefined: `ownedBy` accepts a parameter on the column without comparing it.
- **`ownedBy` and `onlyQueries` read SQL only.** A call to MongoDB on the same route passes them without a word.
- **MongoDB calls without a filter** (`insertOne`, `insertMany`) are not shown to detectors.
- **Fields named inside another language.** `neverFromClient` and `trap` read JSON, forms, and JSON held in a field of either. They do not read the arguments written in the text of a GraphQL query (its `variables` are read).
- **`ownedBy` looks for the table after `FROM`, `JOIN`, `INTO`, `UPDATE` and the like.** `TABLE invoices`, `COPY`, `TRUNCATE`, `LOCK`, `EXPLAIN ANALYZE DELETE`, a cursor, a name in brackets after `USING`, a name after a `JOIN` in doubled brackets (`FROM ((a JOIN invoices ON ...) JOIN b ON ...)`) and a name in a MySQL version comment are not seen as using it.
- **`sequence` compares texts**, without case, accents, marks and invisible characters, and with the digits of every script and letters such as `ø` or `ß` as plain ones, as MySQL does. MySQL holds a few signs more for equal, such as `❶` and `1`: there only a unique constraint stops a code from being used again. `count: 'same'` takes `7` and `07` for two values, though the application may read one number.
- **Bodies that are neither JSON nor a form**, or longer than `body.maxBytes`, have no `request.body`: `neverFromClient` and `sequence` find nothing in them. Keep the body limit of the framework below `body.maxBytes`.
- **Work done while a module loads belongs to the request that loaded it.** In Next.js a file loads on first use. A blocked call there leaves the module broken until the next start: [what to do](guides/detectors.md#where-they-run).
- **A route has the path the client asked for.** A route that is also served under another path, by `rewrites` in `next.config` for one, is not watched there unless `routes` names that path as well. `forge map` does not list rewrites, nor the address that `basePath` or `i18n` gives a route; it says so when the config has one. The method is the one that was sent: where a middleware such as `method-override` turns a `POST` into a `DELETE`, name `POST` or no method at all. A way in that answers every method (a file of `pages/api`) counts as watched, in `forge map --changed` and in the report, once a detector names one of them. So does a way in that makes two kinds of call, once a detector for one of them names it.
- **`forge map` misses routes that no line spells out:** added in a loop (`app[method](path, handler)`, `all.forEach((one) => app.route(one))`), by `openapi()` of `@hono/zod-openapi` or `register()` of `@koa/router`, under a prefix `@fastify/autoload` takes from a folder name, or answered by middleware or by a server without a framework. It names the places where such a route is added, the routers it sees nothing mount (the paths of their routes may lack a prefix), the middleware that makes a dangerous call, the servers, and the files it could not read, understand or find. `pattern` is absent from a route whose path a detector cannot say, such as `/files/:name?`.
- **`pengesa/map.lock.json` follows calls and what they are given, not the conditions around them.** An `if` that is removed, or a function that returns another id, is not a change; a check of the caller that is gone is.
- **`onlyFiles` compares names.** A link inside an allowed folder leads out of it.
- **Memory is per process and per address.** Several instances each count from zero, a restart forgets, and a client with many addresses has many counts (an IPv6 /64 is one). It holds 20,000 counts and 200,000 values per detector: a flood of clients pushes out the ones not seen for longest. So can one client, where a detector of your own calls `seen` with a key that the client chooses: the values have no share for each client. One client starts at most 5,000 counts for each length of window; what it starts after that shares one count. Jobs, and requests whose address is not known, are not held to that: many of them can push out the counts of others. Behind a proxy without `trustProxy`, every visitor has the address of the proxy, and so shares its 5,000.
- **A `request` detector runs once the body has arrived.** What the handler did before it read the body was done. When it never reads the body, the detector runs as the handler begins to answer, with the part of the body that arrived: a refusal then replaces the answer, and undoes nothing. A client that leaves before that is only reported.

## The request layer only flags

The rules that look at request values (`sqli.request`, `shell.request`, `code.request`, `nosqli.request`, `ssti.request`, `jndi.request`, `xss.request`, `path.request`, `proto.pollution`, `ssrf.request`) are `preview` and never block, in any mode, unless a rule is set to `block` by name. They are signatures: a post that quotes an attack is flagged like the attack, and an attack written to avoid the signatures is not flagged. The corpus shows both (see `corpus/` and the replay numbers in [`benchmarks.md`](benchmarks.md)). Do not set them to `block` on routes that accept prose or code.

## False positives

The check is built so that a value the application escaped correctly is never reported, whatever it contains; the differential test holds it to that on every payload it has (see [`benchmarks.md`](benchmarks.md)). The cases left:

- **A value that is also a piece of the query the developer wrote.** A request that sends `' --` to a route whose query contains `'a' --` matches the developer's own text. Values of two or three punctuation characters are the practical case.
- **A value with a line break written into a `--` comment.** It ends the comment, and is reported even when what follows happens to be a comment again.
- **An application that lets users write SQL on purpose** (an admin console, a report builder). Add the route to the allow list for `sqli.sink`.

## Next.js adapter

- **Vercel is unverified.** No deployment was allowed. The wrappers are the path documented there; the support table says "unverified".
- **Guards on Edge check the schema and `auth` only.** There is no installed runtime on Edge to read the mode, the allow list or the client address from, so origin and rate-limit findings are not acted on, and nothing is reported. `withPengesa` in the proxy or middleware is the request layer on Edge.
- **Next 15 middleware on a Node server runs the request layer a second time.** The middleware runs in Next's Edge sandbox, which cannot see the context dispatch started, so a request is inspected at dispatch and again in the middleware: flags are reported twice. `init` writes a middleware only for apps deployed to an Edge runtime. On Next 16, `proxy.ts` runs in the server process and skips the second pass.
- **A server action seen only through `guardAction`** is reported with the path `/`: an action receives its arguments, not its URL. Allow-list entries by path do not match it. Its values are the arguments serialised as JSON, keyed by position (`0.name`); a `File` counts by its name only, and a promise or a stream among the arguments is not read.
- **Rate limits in a guard need the client address.** Without dispatch it comes from `x-forwarded-for` under `trustProxy`, or from nothing: a guard that does not know the address counts nothing, as the engine's own rate limits do. The default store is memory, per instance.
- **A refusal thrown from an action shows Next's error page.** Pass `onRefused` to return a value instead.
- **The proxy reads a body up to `maxBytes`**, from a clone, only for textual types. Next itself truncates request bodies at 10 MB when a proxy or middleware exists.

## Express and Fastify adapters

- **Express 4 does not pass a rejected `async` handler to error middleware.** The block still happens and the 403 is written, but the rejection is unhandled unless the route catches it and calls `next(error)`. Express 5 passes it on.
- **Fastify routes added before the plugin is registered**, and Fastify hooks of the app that reach a sink, still block with a 403 but Fastify logs the block at error level ("reply.sent = true was set").
- **The configuration of the first install wins.** A preload file (`node --import ./pengesa.mjs`) installs first; `pengesa(config)` in the app then keeps that installation and does not read its own `config`.
- **`install` from `pengesa/node`, which `init` writes in `pengesa.mjs`, runs no request rule.** Probes, known vulnerabilities and `.request` rules are then not reported, unless the application mounts an adapter as well, which adds its rules to that installation. The sink layer, deny lists, rate limits and detectors run. [Call the adapter in that file](guides/express.md#or-with-a-preload-file) to have the rules.

## Koa adapter

- **Middleware mounted before `pengesa()`** that reaches a sink still blocks with a 403, but the block escapes to Koa: its `error` event fires and the default handler logs it. The same happens with a preload file and no `app.use(pengesa())`.
- **A block after part of the body was streamed** cannot become a 403; it goes on to Koa as an error.

## Hono adapter and the Fetch entry

Where each build has been run:

| Runtime | Build | Verified by |
|---|---|---|
| Node 22 to 26, `@hono/node-server`, Hono 4 and 5 | Node: request layer at dispatch, sink layer | `packages/hono/test` |
| workerd (Cloudflare Workers) | Edge: request layer, `safeFetch` | Miniflare, `packages/hono/test/edge.test.ts` |
| Bun 1.5, Deno 2.9 | Edge | in-process (`app.request`), `packages/hono/test/e2e` |
| Vercel Edge, Netlify, Fastly | Edge | not verified |

- **Bun and Deno run the request layer only.** No sink is hooked there, even where the runtime emulates Node modules (see design). The code that reads the client address on Bun and Deno was checked against stand-ins for their APIs; a server started with `Bun.serve` or `Deno.serve` was not driven over the network.
- **`safeFetch` judges a host by its text.** There is no DNS lookup on these runtimes, so a public name that resolves to a private address passes, and so does a redirect from a public host to a private one (`fetch` follows it inside the runtime). Calls made with the plain `fetch` are not checked at all. On Node the connect-level check covers all of this and `safeFetch` returns the plain `fetch`.
- **The client address on Workers** is `cf-connecting-ip`, read only when the runtime says it is workerd. Behind another proxy in front of Cloudflare, or in `wrangler dev` with no Cloudflare edge, pass `clientIp`.
- **On Deno the kill switch needs `--allow-env`** (or `--allow-env=PENGESA_MODE`). Without it `PENGESA_MODE` is not read, rather than prompting at startup or throwing.
- **Recipes without a client address.** React Router's middleware gets a `Request` and no address, so its recipe counts no rate limit unless the server passes one through `context`. SvelteKit, Nuxt and Astro give one.
- **A React Router app without a splat route** never runs root middleware for a URL no route matches: a scanner's probes go unseen.
- **Astro pages that are prerendered** never reach middleware at request time.

## Shared rate-limit stores

- **A store that fails leaves the request uncounted** (the deny lists and the rules still apply) and reports the error (`PENGESA_STORE` for Upstash, the client's own error for Redis). A store that does not answer holds each counted request for 2.5 seconds at most (`UpstashStore` for 2), then the request goes on uncounted. ioredis and node-redis queue commands while they reconnect, so the first requests of an outage wait that long. After three slow failures in a row the store is left alone for 5 seconds and requests go on uncounted at once, then one request asks again; requests that were already waiting still wait. For less, set a command timeout on the client.
- **`KvStore` is best effort.** Two hits read at the same moment count as one, and a count written in one location takes up to a minute to reach the others. It slows a client down; it is not an exact limit.
- **Redis and Upstash** were tested against a stand-in server that speaks the Redis protocol and the Upstash REST format, with the real ioredis 6.2 and node-redis 6.4 clients. The two clients also ran once against Redis 7 in Docker, answering, paused and killed; no kept test does that. KV was tested against Miniflare's namespace.

## Command line

- **`doctor` knows only what the running app wrote.** With no status file it checks versions only. The file is written by default in development; in production it needs `PENGESA_STATUS_FILE`, and on a host with a read-only or per-instance disk (Vercel, Workers) there is none to read. Several instances each write their own. The default file is named after the app's root folder, so the server, cron processes, cluster workers and worker threads of one app overwrite each other, and `doctor` shows the last writer; give each a `PENGESA_STATUS_FILE` of its own.
- **`doctor` shows one process.** The workers of a cluster and the copies of a server write the same status file, and the last one to write is the one shown. One that was started without pengesa writes nothing, so nothing says it is there; `doctor` reads the scripts `start`, `dev` and `serve`, a `Dockerfile` and a `Procfile` for a start without the preload file, and no other place.
- **A `matcher` that leaves a path out of `proxy.ts` or `middleware.ts`** leaves it without the request layer on Edge and on function hosts. pengesa is not called there, so it cannot report it.
- **Not tested:** Next.js `'use cache'` and ISR and background revalidation (the cached function may run outside the triggering request's context, or in the context of the request that triggered revalidation).
- **Advisories without a rule are not checked by `doctor`.** It warns only for the ones the rule pack covers (CVE-2025-29927, CVE-2025-55182, CVE-2026-29057). `npm audit` covers the rest. The React server runtime vendored inside `next` has no version of its own and is not checked.
- **`init` guesses the host from files.** An app deployed to Vercel or Cloudflare without `vercel.json`, `.vercel/` or a wrangler config gets no proxy file unless `--edge` is passed.
- **`replay` cannot see what the app does with a value.** A case without a `sink` is judged by the request layer only, which flags and never blocks injections. Sink calls of kinds with no hook in a running app (`html`, `template`, `log`, `assign`) are reported, never blocked.
- **Events can be lost on the way out.** Sinks other than stdout send in the background. Past 1000 queued events new ones are dropped and counted; a batch the endpoint refuses is reported and not sent again; a process that exits, or a serverless instance that freezes, before the next flush loses its queue unless the app calls `flush()` (with `waitUntil` on serverless). stdout is written at once and stays the record.
- **The dashboard shows one machine.** It reads files on the machine it runs on and events posted to its loopback port. Instances elsewhere need their own file or a webhook to a collector the user runs. It keeps the latest 5000 events in memory and shows the latest 300 rows; the file keeps the rest.
- **Allow snippets are proposals.** The dashboard and the report propose an `allow` entry for a path and the rules that matched; whether the event was a false positive is the reader's call.

## AI tooling

- **A model's verdict is an opinion.** `ai triage` and `ai suggest` can call an attack a false positive, or the reverse. The proposed change is narrow, but applying it is a decision the reader makes after looking at the request.
- **Redaction is by shape.** Secrets, emails and token-like strings are caught by their form and field names. A secret with no recognisable shape in an unusual field reaches the provider; `--dry-run` shows exactly what would be sent. Long base64 payloads are masked as tokens, which can hide part of an attack from the model.
- **Prompt injection is contained, not prevented.** A payload can still sway the model's wording or verdict. It cannot change what is parsed (a fixed shape), what config change is proposed (built from the event), or the terminal (control characters removed).
- **The provider sees what is sent.** Use a local model (Ollama) when events must not leave the machine at all.

## What blocking means

In block mode the query is not sent, the command is not started, the file is not opened and the connection is not made. The response is a 403 when nothing has been written yet: JSON for API clients (`/api` paths, `accept` with JSON, server action calls), a short HTML page for browsers, or what `blockResponse` returns. Where the response has already started (a server component that streams, a handler that wrote its headers), the status cannot change; the dangerous call still does not happen.

The application sees an error with `code: 'PENGESA_BLOCKED'`, delivered the way the call reports its own failures:

- a query: through the callback, or as a rejected promise. `mysql2` without a callback throws at the call, as do `better-sqlite3` and `node:sqlite`, which are synchronous. A `mysql` query without a callback emits `error`. `@libsql/client` and `neon()` queries reject. `sqlite3` without a callback, and its `prepare`, throw at the call. A postgres.js query rejects where it is awaited. MongoDB methods reject, except `find`, `aggregate` and `watch`, which return a cursor and throw instead;
- `child_process`: thrown at the call, for the callback forms too, because they return a `ChildProcess` and there is none to return. Node throws from the same functions for an argument it refuses. The promise forms of `util.promisify` reject;
- `fs`: through the callback, as a rejected promise from `fs/promises`, thrown by the `Sync` functions and by `createReadStream` and `createWriteStream`;
- a connection: as the `error` event of the socket, which `http.request` passes on as the `error` of the request and `fetch` as `TypeError: fetch failed` with the error in `cause`. `isBlockedError()` looks at both.
