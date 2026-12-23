# Design

The decisions behind pengesa, each with its reason, so that any of them can be argued with. Background is in `docs/research.md`; what is and is not covered is in `docs/threat-model.md`.

A decision that changed after it was first written carries an **Amended** note with the date and the reason.

## Goal

An open-source, permissively licensed security layer that lives inside a web app. It detects real attacks as they happen and stops them, with nothing to sign up for and no external service. `npm install`, one command, monitor mode first, then block.

Next.js is the flagship target (App Router, proxy/middleware, Edge and Node runtimes, Vercel and self-hosted). Express, Hono and Fastify ship at launch too.

The bar: a security engineer respects it, a junior developer installs it in two minutes.

## Constraints

- Core runs on Edge runtimes: Web-standard APIs only, no `node:` imports, no `eval` or `new Function`, no dynamic WASM compile.
- Fail open: an internal error in pengesa never breaks a request. It allows the request and logs the error.
- Default mode is `monitor`. Nothing blocks until the user switches to `block`.
- Kill switch: the environment variable `PENGESA_MODE=off|monitor` overrides the config at startup, so a bad block can be undone without a code change.
- The published package has zero runtime dependencies and no vendored third-party code. `npm audit` cannot see vendored code, so the CLI and the dashboard are written without libraries. Frameworks are optional peer dependencies; database drivers are not declared at all.
- Node 22, 24 and 26. Next.js 15 and 16.
- No telemetry, no phone-home, no update check. The only outbound calls are the ones the user configures.

## D1. Three layers, each blocks only what it can be sure of

1. **Request layer.** Blocks only the unambiguous: known-CVE exploit shapes, scanner probes, protocol abuse, rate limits, deny lists. Generic injection patterns here only *flag* the request and attach the suspicious values to its context.
2. **Sink layer** (Node runtime). Blocks at the dangerous call: SQL query, shell command, file path, outbound request. It blocks when a value that came from the current request appears in the sink argument **and changes its structure** (adds SQL tokens, shell operators, `../` segments, or resolves to a private address).
3. **Developer layer.** Small helpers the user adds to their own code for what no library can infer: server action guards, schema validation, auth checks.

Reason: request-side pattern matching is the source of both WAF false positives and WAF bypasses. A string like `O'Brien OR 1=1` in a blog comment is harmless until it reaches a query unescaped. Deciding at the sink removes most false positives and most encoding bypasses, because the sink sees the final decoded value. The one project that blocks request patterns by default and publishes its numbers measures 0.6 to 3.3% false refusals on legitimate input chosen to look suspicious (`docs/research.md`, ironwall).

**Where the request layer runs.** On a Node server it runs at HTTP dispatch, installed from the same startup call as the sink layer, before the framework sees the request. It cannot be skipped by a middleware `matcher`, it sees the real socket address, and it is the only place a rule for CVE-2025-29927 can work. Middleware/proxy is used only where there is no Node server to hook (Edge runtimes). One install point on Node means one file for the user.

**CVE rules never stop at a size cap.** They scan the body as a stream for the whole request on the vulnerable surface. Where a full scan is impossible (Edge with a hard limit), the rule's own over-cap policy applies: block when the installed framework version is vulnerable, flag otherwise.

**Amended 2026-12-19.** Research found that "middleware did not run" is the most repeated bug shape in Next.js: at least eight advisories from CVE-2025-29927 to CVE-2026-154809 (`docs/threat-model.md`, "The middleware-bypass class"). Two additions follow:

- On Edge, where the request layer has to live in middleware, it inherits every bug in that class. The support table says "request layer, subject to framework matcher bugs" for Edge instead of presenting the two placements as equal.
- A request-layer rule `protocol.internal-header` refuses framework-internal headers that arrive from the network (`x-middleware-subrequest`, `x-middleware-invoke`, `x-invoke-*`, `x-now-route-matches`). It ships as `preview`, because some platforms set these headers on legitimate internal hops and that has to be measured first.

## D2. Sink instrumentation: the wrapper is the primary path for databases, and a hook counts only once it has fired

- Node builtins are patched in place at startup, followed by `module.syncBuiltinESMExports()`. Builtins are never bundled, so this is reliable.
- Database drivers: `const db = guard(new Pool(...))` is the **documented primary path**. It always works: bundled code, ESM, any runtime.
- Auto-hooking of drivers is on by default as a second net. Drivers are resolved with `createRequire` from the app root, never with a literal or variable `require` (both break Next builds).
- **A hook is reported as active only after a real call has passed through it.** Until then it is "installed, not yet seen". The startup line, `pengesa doctor` and the dashboard all use these words. A bundled copy of a driver therefore shows up as "never seen", with the fix: use `guard()`.
- Bundlers can load two copies of pengesa. All shared state (context store, hook registry, config) lives behind `globalThis[Symbol.for('pengesa')]`, and errors are recognised by a `code` property, never by `instanceof`.
- Outbound requests are checked at **connect level** (`dns.lookup` and socket connect), not by replacing global `fetch`. The check sees the address that is actually dialled, which defeats DNS rebinding without pinning tricks, covers `http`, `https`, `fetch` and any client library, and does not collide with Next's, Sentry's or OpenTelemetry's own `fetch` patches.
- `fs` is on Next's hottest path. Its hook does one boolean check and returns unless the current request carries a value that looks like a path (`..`, absolute path, encoded separators). It ships as `preview` and is dropped from the defaults if the benchmark shows a cost.

Reason: silent partial protection is the worst outcome for a security tool. "Hook installed" and "hook working" are different facts: a driver that Next bundles reports a successful patch and never fires. None of the projects read in `docs/research.md` can tell the two apart; the ones that mention the problem tell the user to list the driver in `serverExternalPackages` and stop there.

How others do it, for comparison: Zen and Patchborn rewrite modules as they load (`module.registerHooks`, `import-in-the-middle`), which needs a preload flag on the start command and, for Zen, standalone output on Next. Zen checks SSRF by wrapping the `lookup` option of each request and patching undici. Pengesa's bet is that patching builtins plus an explicit wrapper covers the same ground from `instrumentation.ts`, with no flag.

**Amended 2026-12-20 (copies).** "Seen" was counted per driver, so with two copies of `pg` on disk the report read `active` once either fired, even when the routes used the unhooked one. It is now counted per patched copy: every `pg` copy found from the app root is patched, plus each copy `guard()` meets, and the report says `active (2 copies on disk, 1 seen)` until each has fired. A copy loaded through a path pengesa never resolved stays out of reach, and only `pg` is scanned for copies (`limits.md`, Database drivers).

## D3. Request context through AsyncLocalStorage

The adapter stores the request's user-controlled values (query, path params, headers, cookies, parsed body) in an `AsyncLocalStorage`. Sinks read it. If there is no context (cron job, startup), sinks do nothing.

Reason: it is what makes D1 possible without touching the user's code.

The context starts at HTTP dispatch on Node, with no user code. Body values are added lazily as the app reads the body. `guardRoute()` and `guardAction()` also start a context, for the places where dispatch cannot be hooked. The proxy/middleware never passes context to the app through a header, because a client could forge it.

Known ways to lose the context, each tested and documented: batching layers such as DataLoader, job queues, worker threads, and callbacks registered before the request started. Where a sink is reached with no context it does nothing, and `doctor` can report how many sink calls ran without one.

**Amended 2026-12-20.** Work with no request (queues, cron jobs) can now have a context of its own: `guardJob()` (D19). Without it, the above still holds.

**Amended 2026-12-20 (structural gaps).** A context is no longer one per HTTP request only. After a WebSocket handshake, each read that completes a client message runs its listeners in a context of the handshake's values plus that message; a compressed message is not inflated but marks the context incomplete. HTTP/2's raw `stream` event starts a context from the pseudo-headers and the stream body. Other upgrades and `connect` tunnels keep the handshake's context, payload unread.

## D4. Hand-written tokenizers, held to outside evidence

SQL (Postgres, MySQL, SQLite), shell and path checks use small tokenizers in TypeScript. Request-layer signatures may use regex, but only linear-time ones, checked by a fuzz test.

The method is the one the field has converged on: replace the request value inside the sink argument with neutral filler of the same length, tokenize both versions, and compare. If the token structure differs, the value brought syntax of its own. Zen does this with the tokenizer of the Rust `sqlparser` crate compiled to WASM; ironwall and Patchborn do it with hand-written tokenizers.

The alternative to writing one is to ship that WASM tokenizer. The sink layer is Node-only, so Edge limits are not the argument against it. The arguments are: no binary blob in a package that promises nothing vendored, code a security engineer can audit in an afternoon, and no cold-start cost. The price is that dialect quirks (MySQL conditional comments and backslash modes, Postgres dollar-quoting and `E''` strings) are exactly where hand-rolled tokenizers get bypassed.

So a dialect is only `stable` when it passes D18. One that does not ships as `preview`. If the Postgres tokenizer cannot be brought to pass, the fallback is to load a WASM tokenizer lazily in the sink layer; that would be recorded here as an amendment.

**Amended 2026-12-19.** The original text said: when the tokenizer cannot classify part of a query that contains user input, treat it as an injection. That stays the intent, and it is stricter than Zen, which allows such a query unless `AIKIDO_BLOCK_INVALID_SQL` is set. But folding it into `sqli.sink` would let a tokenizer gap block legitimate queries under a stable rule id. It is now its own rule, `sqli.sink.unparsed`, which starts as `preview` (flags, never blocks) and is promoted per dialect once the false-positive runs on real apps show it quiet. Reason: D15's promise that a stable rule does not start blocking legitimate traffic.

## D5. Monitor by default, fail open, time-boxed

Default `mode: 'monitor'`. Internal exceptions are caught, logged and allow the request. Body inspection is bounded (size cap, textual content types only). Per-request overhead budget: under 0.5 ms p99 for the request layer on a normal request, enforced by a benchmark in CI.

Fail open has one exception: CVE rules past the size cap (D1). Events never carry raw secrets: the event schema masks cookie values, authorization headers, and fields whose names look like credentials, and truncates matched values, from the first version of the schema.

Reason: it must never break production on day one, and logs go to third-party drains.

## D6. Client IP is never guessed

IP comes from the platform when it is known (Vercel, Cloudflare, the socket). Forwarded headers are trusted only when the user sets `trustProxy`. `pengesa doctor` warns when the config looks wrong.

Reason: a rate limiter keyed on a spoofable `X-Forwarded-For` is decoration.

## D7. Rate-limit store is an interface; memory is the default

`memory` works out of the box and is honest about being per-instance. Adapters for Redis, Upstash and Cloudflare KV/Durable Objects implement a four-method interface. Docs say clearly that on serverless, memory limits are best effort.

## D8. Frameworks at launch

- **Launch:** Next.js 15 and 16 (`pengesa/next`), Express 4 and 5 (`pengesa/express`), Hono (`pengesa/hono`), Fastify 4 and 5 (`pengesa/fastify`), plus a generic Fetch-API entry (`pengesa/fetch`: `inspect(request) -> decision`).
- **Launch as documented recipes on the generic entry, with a tested example each:** NestJS (uses the Express or Fastify adapter), SvelteKit `hooks.server`, React Router/Remix, Nuxt/h3, Astro middleware.
- **Later:** dedicated SvelteKit, Nuxt and React Router packages when someone asks, Koa, Elysia. Python is a separate project, not a port.

Reason: Express, Hono, Next and Fastify cover the large majority of server-side JS by downloads (`docs/research.md`). Hono brings Workers, Bun and Deno. Nest runs on Express or Fastify. The others have a tenth of the usage or less and all speak Fetch `Request`, so the generic entry serves them with ten lines.

## D9. Next.js specifics

- `npx pengesa init` creates `instrumentation.ts` with one `register()` call. That one file installs the request layer at dispatch and the sink layer. If the file already exists, `init` does not edit it: it prints the two lines to add. No AST editing.
- `proxy.ts` (Next 16) or `middleware.ts` (Next 15) is only generated when the app runs on an Edge runtime, and the same rule applies: create if absent, print instructions if present.
- `guardAction(schema, fn, opts)` for server actions: origin check, optional rate limit, schema validation through Standard Schema (zod, valibot, arktype), optional `auth` callback. `guardRoute()` gives the same for route handlers.
- Virtual patches for Next and React CVEs ship in the default rule pack and act only when the installed version is vulnerable. `pengesa doctor` warns about vulnerable versions. A virtual patch buys time; the docs say "upgrade" first.
- Fixtures and generated code must build under `cacheComponents` (the `create-next-app` default) and without it.

**Amended 2026-12-19.** "Virtual patches for the Next and React CVEs" over-promised. Of the 87 advisories published on `vercel/next.js`, most have no request shape a rule could match without guessing: decoder RCEs in the image optimizer, the second RSC RCE of October 2026 (CVE-2026-126187), Server Component denial of service, cache poisoning. The rule is now:

- A CVE gets a request rule only when its exploit has a request-visible shape that legitimate traffic does not have. At launch that is CVE-2025-55182 and CVE-2025-29927, with the candidates listed in `docs/threat-model.md` added as `preview` once their public proofs of concept are reduced to shapes.
- Every other advisory is a `doctor` warning tied to the installed version of `next`, `react-server-dom-*` or `sharp`. The README never implies otherwise.
- `guardAction` treats `Origin: null` as cross-origin on every Next version (CVE-2026-27978), since the helper does its own origin check anyway.

## D10. Visibility in v1

- JSON event lines on stdout, always (works on Vercel and any log drain).
- Sinks: JSONL file, generic webhook, Slack and Discord formatting.
- `npx pengesa dashboard`: a local page, hand-written with no third-party code, served by the CLI that reads the JSONL file or receives events on a local ingest port. No cloud, no account, no dashboard route mounted inside the user's app by default.
- `npx pengesa report`: a Markdown summary of a period.

Reason: a hosted dashboard is what makes the competitors non-local. A CLI dashboard has no attack surface in production.

## D11. AI is offline, optional and never trusted

Entry `pengesa/ai`, used only through the CLI: `pengesa ai explain <event>`, `ai triage` (batch-classify flagged events), `ai suggest` (propose an allow rule for a false positive or a new rule, as a diff the human applies), `ai report`.

- Bring your own key (any OpenAI-compatible endpoint or another hosted provider) or a local model (Ollama). Plain `fetch`, no SDK dependency.
- Built last among the features, after the protection is proven.
- Never in the request path. No model call can allow or block traffic.
- Events are redacted (secrets, tokens, emails) before leaving the machine, and the user sees what is sent with `--dry-run`.
- Attack payloads are untrusted input to the model. They are passed as data, and the model's output is only ever shown or written as a proposed diff.
- Model IDs come from the provider docs at build time.

Amended 2026-12-22: a model near the running application was tried, and does not ship. An optional reviewer read what the rules had reported and let through, one client at a time and in the background, and could have a client refused for ten minutes. The bar was set before it was written: at most 1% of ordinary visits held. On sessions kept aside it held 32 of 36 attackers, and 5 of 100 ordinary visitors. The numbers and the way to repeat them are in [`benchmarks.md`](benchmarks.md#would-a-language-model-catch-what-the-rules-only-report). The rule above stands: no model call can allow or block traffic.

## D12. One published package, many internal ones

Users install **one package**, `pengesa`, and import from subpaths: `pengesa/next`, `pengesa/express`, `pengesa/fastify`, `pengesa/hono`, `pengesa/fetch`, `pengesa/node`, `pengesa/ai`. The same package carries the CLI (`npx pengesa init`).

Inside the repo the boundaries stay strict: a pnpm workspace of private packages that a build step assembles into the published one.

```
packages/core       engine, detectors, rate limit, events (Edge-safe)
packages/rules      rule packs, one file per rule, with fixtures
packages/node       sink layer for Node
packages/next       Next.js adapter
packages/express    packages/fastify    packages/hono
packages/ai         optional AI tooling
packages/cli        init, doctor, dashboard, report, replay, ai
packages/pengesa    the published package: subpath exports, bin, bundled output
corpus/             attack and benign request fixtures (the replay suite)
examples/           demo app and recipe apps
docs/               design, threat model, limits, guides
```

- Each subpath is its own entry point with `exports` conditions (`edge-light`, `workerd`, `node`, `import`, `require`), so an Edge bundle never pulls Node code and unused adapters cost nothing.
- A boundary test fails the build if a private package imports one it may not (core imports nothing; rules import core; adapters import core and node; nothing imports ai or cli).
- TypeScript strict, ESM first with CJS builds, vitest, changesets.

Reason: "one install" is literal this way. There is one version, so core and an adapter can never be mismatched, which matters for a security tool. Import paths are the hardest thing to change after launch.

Adding a rule is one file plus fixtures. Adding an adapter is one private package that maps the framework request to core's `RequestLike` and applies a `Decision`, plus one line in the exports map. Both have a guide and a template.

## D13. Licence: Apache-2.0

Reason: permissive like MIT, plus an explicit patent grant and a clear inbound contribution clause (section 5), so no CLA is needed. It is the norm for security infrastructure (Coraza, the Arcjet SDK). It is what makes pengesa usable in closed-source commercial apps, which is the exact point where Zen's licence requires a purchase (`docs/research.md`).

## D14. Honest limits

`docs/limits.md` and a README section state what pengesa does not do: broken access control and IDOR, business logic abuse, volumetric DDoS, stored XSS output encoding, supply-chain attacks, secrets in the repo, and anything on a runtime where the sink layer cannot run (Edge has the request layer only).

It also states the limits of the technique itself:

- **Transformed input.** The sink check looks for a request value inside the sink argument. If the app decodes, parses, re-encodes, lowercases or splits the value on the way, the match can be missed. The sink layer also matches the common transforms of each value (URL-decoded, base64-decoded, JSON-unwrapped, case-folded, trimmed), and the limit beyond those is documented with examples.
- **Second-order injection.** A value stored today and used in a query tomorrow has no request context. Amended 2026-12-20: checked where the application marks it with `untrusted()` (D19), and still a limit where it does not.
- **Context loss** (D3).
- **Code execution.** An attacker who already runs code in the process can unhook everything. Pengesa tries to stop them getting there; it is not a sandbox.

**Amended 2026-12-19.** Two limits added from the threat model:

- **Split payloads.** Two request values that are harmless alone can join into an injection. When more than one request value appears in the same sink argument, the structure check runs for each and for all of them replaced together.
- **Edge middleware placement** (D1 amendment): on Edge the request layer can be skipped by framework matcher bugs.

## D15. Stable contracts: rule ids, config and events are versioned

- Every rule has a permanent id (`sqli.sink`, `cve.2025-55182`, `probe.dotenv`). Users write allow lists against ids, so an id is never renamed or reused.
- Every rule has a level: `stable` or `preview`. `block` mode blocks on stable rules only; preview rules only flag. A new rule ships as preview and is promoted in a later release after it has run against the corpus and real traffic.
- The config has one shape, validated at startup with a readable error, and the event JSON carries a `schema` version. Changes to either follow semver.

Reason: the promise "it will not break production" has to survive updates too. Without levels, a patch release that adds a rule could start blocking a user's legitimate traffic overnight.

**Clarified 2026-12-19 (core engine).** A user can still opt one preview rule into blocking by naming it: `rules: { 'protocol.internal-header': 'block' }`. That is a choice the user makes for one id, so it does not break the promise above; the global `mode: 'block'` never does it. The `PENGESA_MODE` kill switch overrides per-rule `block` too. Engine-level rules: `ip.deny` and `ratelimit` (both stable).

Rule ids fixed so far: `sqli.sink`, `sqli.sink.unparsed`, `input.untracked`, `nosqli.sink`, `shell.sink`, `path.sink`, `ssrf.sink`, `cve.2025-55182`, `cve.2025-29927`, `cve.2026-29057`, `protocol.internal-header`, `protocol.method-override`, `protocol.null-byte`, `protocol.oversized-header`, `probe.dotenv`, `probe.vcs`, `probe.secrets`, `probe.cms`, `probe.server-tools`, `probe.scanner-agent`, `sqli.request`, `shell.request`, `nosqli.request`, `ssti.request`, `jndi.request`, `xss.request`, `path.request`, `ssrf.request`, `xss.reflected`, `proto.pollution`, `csrf.origin`. `cve.2025-66478` is never used: that CVE was rejected as a duplicate of CVE-2025-55182.

## D16. Blocking at a sink means the dangerous call does not happen

In `block` mode a sink throws an error with `code: 'PENGESA_BLOCKED'` before the query, command, file access or request runs. Adapters turn it into a 403 where the framework lets them. Where app code catches the error, or a framework renders its own error page, the status code may differ, but the dangerous call still did not run. Docs state this.

## D17. Not in v1, on purpose

Security headers and CSP (helmet and Next already do this), bot fingerprinting and CAPTCHA, email validation, IP reputation feeds, a hosted dashboard, auto-blocking of repeat offenders across instances. Each is listed in `docs/roadmap.md` with the reason. A small, correct v1 beats a wide one.

## D18. Evidence the author did not write

A corpus written by the person who wrote the detector proves little. Before a detector or dialect is `stable`:

- **Differential test against the real engine.** For SQL, each case is run through real Postgres, MySQL and SQLite (Docker and `better-sqlite3`): the engine's own parse of the query with and without the user value is the ground truth for "did the structure change", and the tokenizer must agree. A real parser is used as a dev-only dependency where the engine cannot answer directly.
- **External payload sets**, used as test input and redistributed only where the licence allows.
- **False-positive runs on real apps** in `block` mode, driven through their normal flows.
- **The bypass log is public**: every attempt, including the ones that worked and how they were fixed or why they are a documented limit.

Reason: this is the answer to "why trust this over the other new projects", and it is the only one that counts. No project read for `docs/research.md` checks its SQL verdicts against a database engine, and the newest one says in its own limits file that every test case was written by the rule author.

**Amended 2026-12-19.** The payload sets are now named, with licences checked (`docs/research.md`, "External payload sets"): the libinjection test corpus (BSD-3-Clause), PayloadsAllTheThings and SecLists (MIT) and the Core Rule Set regression tests (Apache-2.0) may be committed with their notices. sqlmap is GPL: its tamper output is generated at test time by running sqlmap from outside the repository, and neither the tool nor its output is committed. `payloadbox/sql-injection-payload-list`, the set Zen uses, is no longer reachable and is dropped.

## D19. Second-order input is marked by the application, not guessed

*Added 2026-12-20, after an outside reviewer's report: a name stored by a bound insert and concatenated into a query by a weekly digest job, with no request in scope, returned every row.*

Two helpers in the developer layer, exported from `pengesa/node` and every Node adapter:

- `guardJob(name, handler)` runs work that has no request (a queue consumer, a cron job, a worker's message handler) in a context of its own, so the sink checks run there.
- `untrusted(value)` adds the text leaves of a value (a row, rows, a document, a job's payload) to the current request or job, with the new value source `stored`. Every sink then checks them like the request's own values, under the same rule ids.

Nothing else changes: no new rule, no hook, no configuration. A job marks nothing by default, so a job that is only wrapped checks nothing.

Options weighed and set aside:

- **Remember the request values the application writes** (the parameters of an `INSERT` or `UPDATE`) and look for them in later queries. A finding would be certain, since the value came from a client. But the memory lives in one process and is lost on restart, and a weekly job usually runs after a deploy, often in another process. That is the reviewer's case exactly. Nobody could tell whether a value was still remembered, which is the silent partial protection D2 calls the worst outcome. It also needs parameter hooks on five drivers and adds work to every write.
- **Treat every value read from the database as client input.** This would catch the reviewer's case anywhere, but it is not sure of anything: stored SQL fragments, catalogue reads and ORM schema tools (Payload pushes its schema at startup) build queries from values they read. It would cost time on every result set, need result hooks on six drivers (cursors and iterators included), and could never leave `preview` without breaking D1.
- **Documentation only.** A sure, cheap tool exists, so the limit should not be left as it was.

Reason: D1 says each layer blocks only what it can be sure of, and the developer layer exists for "what no library can infer". Which stored columns a user wrote is that kind of fact. Once the application states it, the check is the existing one with its existing evidence. A value marked after it was read back is checked as storage returned it, so truncation, charset conversion or normalisation by the database cannot hide it, which neither automatic option could promise. The price is that an application has to call the helpers. `doctor` points at them whenever sink calls ran with no context, and the README and `limits.md` say that an unmarked value still gets through.

Details:

- A job's event has the method `JOB`, which no HTTP parser accepts, and the job's name as its path. The allow list does not apply to jobs: an entry for a job's name would also open an HTTP route of that path. `allowEntryFor` proposes nothing for a job event.
- A job always runs in a context of its own. Started while a request is served, it takes that request's values as candidates, never its allow list, cap or identity (amended 2026-12-20: it used to keep the request's whole context for the life of the process).
- Marks are kept per request or job, the 1,000 most recent distinct texts; one `untrusted()` call that loses its own marks is reported once under `input.untracked` (amended 2026-12-20: the cap used to be a total that filled and stayed full). Only arrays and plain objects are walked; driver result wrappers are unwrapped to their rows.
- `guardTool(name, handler)` is `guardJob()` with the first argument marked, for a tool a model calls (added 2026-12-23). One thing differs: an absolute path the model gave is not reported, since naming a file from the root is how such a tool is used.
- `untrusted()` outside any context checks nothing, and says so once through `onError`. In a process where pengesa was never installed, `guardJob()` and `untrusted()` say so once on stderr (amended 2026-12-20).
- Values fetched by the server (OAuth profiles, API responses) and session data are the same case as stored values and are marked the same way. Outbound response bodies are not marked automatically: that would break D1.
- Evidence (D18): the reviewer's case and five variants are round 6 of the bypass log. The external payload sets of the SQLite differential are stored, read back in a job and judged by SQLite: the verdict in the job equals the verdict in the request in all 737,562 cases (`benchmarks.md`).

## Context and hooks: what works where

Measured on 2026-12-19 with a throwaway library installed from `instrumentation.ts` (one `register()` call), on Node 26.3 and macOS, against Next 16.5.3 and Next 15.5.31. Each cell is the result of a test that was run. "Both" means the Turbopack build and the webpack build gave the same result.

| Mechanism | Next 16 dev | Next 16 start | Next 16 standalone | Next 15 dev | Next 15 start | Next 15 standalone | Vercel |
|---|---|---|---|---|---|---|---|
| Context started at HTTP dispatch, read in a route handler (GET and POST), survives `await` | works | works (both) | works (both) | works (both) | works (both) | works (both) | unverified: no deployment was allowed |
| Same, in a server component | works | works (both) | works (both) | works (both) | works (both) | works (both) | unverified |
| Same, in a server action | works | works (both) | works (both) | works (both) | works (see note 1) | works (see note 1) | unverified |
| Context and socket IP visible in `proxy.ts` / `middleware.ts` | works | works (both) | works (both) | fails: Edge sandbox has its own global | fails: same | fails: same | unverified; expected to fail, see note 2 |
| Request body seen at dispatch without wrapping the handler (JSON, action multipart) | works | works (both) | works (both) | works (both) | works (both) | works (both) | unverified |
| 403 at dispatch before the framework runs (probe path, `x-middleware-subrequest` header) | works | works (both) | works (both) | works (both) | works (both) | works (both) | unverified |
| Hooks fire: `child_process`, `pg`, `better-sqlite3` | work | work (both) | work (both) | work (both) | work (both) | work (both) | unverified |
| Auto-hook on `mysql2` (bundled by Next) | fails: patched, never fires | fails: same | fails: driver not found on disk | fails: patched, never fires | fails: same | fails: driver not found on disk | unverified |
| `guard()` on the same `mysql2` connection | works | works (both) | works (both) | works (both) | works (both) | works (both) | unverified; needs no hook |
| "Seen a real call" tells the two apart (`mysql2.query` seen 0, `guard:mysql2` seen 1) | works | works (both) | works (both) | works (both) | works (both) | works (both) | unverified |
| Outbound block: private literal, name resolving to a private address, redirect to a private address; `fetch`, `http`, `https` | works | works (both) | works (both) | works (both) | works (both) | works (both) | unverified |
| Outbound block on a reused keep-alive socket | works | works (both) | works (both) | works (both) | works (both) | works (both) | unverified |
| Legitimate outbound requests and keep-alive reuse unaffected | works | works (both) | works (both) | works (both) | works (both) | works (both) | unverified |
| Stream scan at dispatch: match after 50 MB of padding, match split across chunks | works | works (both) | works (both) | works (both) | works (both) | works (both) | unverified |
| Two bundled copies share one registry | n/a | works (both) | n/a | n/a | n/a | n/a | unverified |

Controls on plain Node servers, same library: Express 5.3.0 and Hono 5.0.3 on `@hono/node-server` 2.1.13. Context at dispatch, hooks, outbound block, 403 at dispatch and stream scan all work on both.

Notes:

1. On Next 15.5.31 built with Turbopack, a server action posted as a plain HTML form (no JavaScript) returns 500 from inside Next's renderer. It does so with the library fully disabled, so it is not caused by the hooks. The same action called the way the client runtime calls it (`Next-Action` header) runs, with the context present and the body seen.
2. Vercel was not tested: the owner had not allowed a deployment. What can be read from `@vercel/next` 41.0.0: the function entry exports a plain `(req, res)` handler built from `nextServer.getRequestHandler()` with `minimalMode: true`, and middleware is a separate entry. So on Vercel the proxy/middleware runs apart from the render function and cannot share an in-process context with it, and whether an in-process `http.Server` emits `request` depends on Vercel's runtime, which is not public. Until it is tested, the documented path on Vercel is `guardRoute()` and `guardAction()` plus `guard()` for the database, and the README support table says "unverified".

### What the measurements showed

**Dispatch.** Wrapping `http.Server.prototype.emit` for the `request` event, from `instrumentation.ts`, starts the context before any framework code on every self-hosted mode of Next 15 and 16, and on Express and Hono. Cost with everything installed and no attack, 6,000 sequential keep-alive requests against Next 16 standalone, two alternating runs each: GET p50 0.157 to 0.158 ms with the library against 0.159 to 0.214 ms without; POST of a 1 KB JSON body p50 0.191 to 0.312 ms against 0.188 to 0.192 ms; p99 between 0.4 and 1.0 ms in all runs with no consistent difference. The overhead is below what this method can resolve; the CI benchmark has to isolate the layer to enforce the 0.5 ms budget.

**Stream scan.** The body is observed by wrapping `push` on the incoming request, which sees each chunk before the application can read it. Nothing is buffered beyond a tail of pattern length minus one, so a match split across chunks is found. On a match the chunk that completes the pattern is never delivered: a 403 is written and the request is destroyed. A pattern placed after 50 MB of padding was blocked with resident memory flat (190 to 291 MB on a run that had just carried a 50 MB benign upload; 767 to 756 MB in dev). Two things to handle in the real implementation: the application's own read fails with a connection error and some frameworks then try to write a response of their own (Hono's Node adapter logged `ERR_HTTP_HEADERS_SENT`), so the response object has to be made inert after a block; and Next itself truncates request bodies at 10 MB when a proxy or middleware file exists (the handler received 10,485,530 of 52,428,800 bytes with status 200), which is one more reason the scan cannot live behind the framework.

**Database hooks.** Resolving drivers with `createRequire` from the working directory patches `pg` and `better-sqlite3`, and the patches fire, in every mode. For `mysql2`, which Next bundles, there are two failure shapes: under `next dev` and `next start` the copy in `node_modules` is patched and never called; in a standalone build copied out of the project the driver is not on disk at all. In a standalone directory left inside the project, `createRequire` walks up and patches the parent project's copy, which is never used either. In all three the "seen" counter stays at zero, so the report is right without having to know which shape it is. `guard()` fired in every mode.

**Outbound requests.** One hook on `net.Socket.prototype.connect` covers `http`, `https` and `fetch`, including Next's patched `fetch`: literal addresses are checked directly and names are checked by wrapping the `lookup` option of that one connection, so the verdict is on the address being dialled. A redirect from an allowed host to a private one opens a new connection and is caught there.

**Two copies.** Next really does load two: the instrumentation bundle and a route bundle each carry their own copy of the library, under Turbopack and under webpack. With the registry behind a global symbol the second `install()` found the first, nothing was wrapped twice (one count per call), and an error created by one copy was recognised by the other through its `code`.

### Amendments from the measurements (2026-12-19)

**D1.** Confirmed as written. Added: the stream scan withholds the chunk that completes a match rather than only reporting it, and a blocked response object is made inert so the framework cannot write over it.

**D2.**

- The outbound check is implemented at socket connect, by wrapping the connection's own `lookup`, and not by patching `dns.lookup` globally. Reason: it keeps the verdict tied to one connection and leaves DNS use outside connections alone.
- Connect level alone is not enough. A keep-alive socket that the application opened legitimately to an internal host is reused for a later request-derived URL with no new connect, and the connect hook never runs. A second check runs when a request is written to an existing socket, through the `undici:client:sendHeaders` and `http.client.request.start` diagnostics channels, and destroys the socket on a block. Measured: blocked with zero new connections, and the next legitimate internal call succeeded.
- A redirect target does not appear in the request's values. The check therefore marks a request context once it has dialled a host that came from the request, and refuses private addresses for the rest of that context. That was coarse, and it was replaced: see "Builtin sinks" below, where the redirect chain is followed hop by hop.
- A blocked `fetch` rejects with `TypeError: fetch failed` whose `cause` carries the `code`. Recognising a block means checking `error.code` and `error.cause.code`.
- "Driver not found" is a third hook state next to "installed, not yet seen" and "active", and `doctor` words it as "not on disk: bundled or not installed; use `guard()`".

**D3.**

- On Next 15 the middleware runs in the Edge sandbox even on a Node server: it sees neither the registry nor the context. Nothing needs it to, because the request layer is at dispatch. On Next 16 `proxy.ts` runs in the server process and sees both.
- Vercel stays unproven (note 2). The wrappers are the documented path there until the owner allows a test deployment.
- A sink block inside a route handler reaches the client as the framework's own 500 unless something converts it. Since the dispatch layer owns the response object, a sink block answers 403 itself when headers are not yet sent, and the response object is then made inert so the framework's error page is discarded. Measured in the vertical slice (below).

### The vertical slice (2026-12-19)

One attack carried through every layer on Next 16.5.3 (`next start`, Turbopack build, `cacheComponents` on), `pg` 8.23.1 and Postgres 17 in Docker, with the package installed from its tarball. The end-to-end test (`pnpm test:e2e`) runs the same build in block mode, in monitor mode and under `PENGESA_MODE=off`.

| Where the injection arrives | Block mode | Notes |
|---|---|---|
| Route handler, query string, automatic hook | 403, query not run | |
| Route handler, query string, `guard()` | 403, query not run | the route bundle carries its own copy of the library and shares the registry |
| Route handler, JSON body | 403, query not run | body captured as the handler reads it |
| Server action (form post) | 403, action result unchanged | multipart body |
| Server component under `cacheComponents` | 200, no row rendered, query not run | the static shell is sent before the query, so the status cannot change (D16) |

The same input through a parameterised query passes; quoted input that stays inside its string (`DROP TABLE users; -- or 1=1`) passes through the vulnerable query; monitor mode logs one event and lets the query run; `PENGESA_MODE=off` hooks nothing.

Decisions taken while building it:

- **`sqli.sink` ships as `preview`.** Block mode alone does not make it block; the slice sets `rules: { 'sqli.sink': 'block' }`. It is promoted to `stable` only when the Postgres tokenizer has passed D18.
- **A sink block answers at once.** The sink writes the 403 and then raises the error (or rejects, or calls the driver callback with it, whichever way the driver reports its own errors). An application that catches the error cannot turn the response back into a 200. When the response has already started, nothing is written and only the dangerous call is prevented.
- **Dispatch stays synchronous unless the request layer has work.** With no request rule, rate limit or deny list, the `request` event is emitted in the same tick, inside the context. Otherwise it is emitted after the engine has decided, which is asynchronous because rate-limit stores are.
- **A query is checked once per request.** `pg` passes the same text through `Pool.query` and `Client.query`, and `guard()` can sit on top of the automatic hook; the second sight of the text last allowed is skipped, so monitor mode logs one event per query.
- **`Pool.connect` callbacks are bound to the request that asked.** A callback that waited in the pool's queue otherwise runs in the context of the request that released the client.
- **Structure check.** A request value found in the query is harmless when it stays inside one token: inside a string, quoted name or comment without touching the delimiters, or as one word or number (a sign and a number count as one). Anything else is reported, including a value that swallows the developer's closing quote through an escape pair (`\'` in an `E''` string, or a trailing `'` that pairs with the closing one) and a value that opens a nested block comment. When a present value contains a backslash, the query is also read as Postgres reads it with `standard_conforming_strings = off`. Values of one character and values made only of letters, digits and `_` are not examined.
- **Value forms looked for** (D14): as sent, percent-decoded (repeatedly), unicode- and entity-decoded, base64-decoded when the result is text, the leaves of a value that is JSON, each of those trimmed, lowercased and uppercased, and each path segment. At most 4,000 forms per request; values over 8 KB are matched as sent only.

Not covered by these measurements: Node 22 and 24, Linux and Windows, Vercel, Workers, HTTP/2 servers, and `worker_threads`.

### Proof of the slice (2026-12-19)

The slice was then held to D18. The numbers are in `docs/benchmarks.md`, the attempts in `docs/bypass-log.md`, what is left in `docs/limits.md`.

- **Differential test.** 43,271 values from libinjection, PayloadsAllTheThings, sqlmap's tamper scripts and our own attempts, in 21 query contexts, judged by Postgres 17: no structure change went unreported except single tokens, which are allowed by design. The hand-written tokenizer stays; the WASM fallback of D4 is not needed for Postgres.
- **False positives.** Umami and Payload in block mode through their normal flows: no block in 6,376 queries.
- **Cost.** Under a microsecond for a parameterised query; about 0.2 ms per request on a route that queries the database.

Changes it forced:

- **A value is also looked for in its escaped forms** (quotes doubled, backslash-escaped, `LIKE`-escaped). Escaping that is wrong for the place is the common real bug, and the query then holds the escaped text.
- **The reading of backslashes follows the server.** The `pg` hook reads `standard_conforming_strings` from the connection's parameter status. While unknown, a query that holds a backslash is read both ways.
- **Forms added:** Unicode NFC and NFKC, whitespace collapsed. Values are kept as sent before any transformed form, so padding cannot push a plain payload past the cap of 4,000.
- **New rule `input.untracked`** (`preview`). A request that went over a capture limit (1,000 values per source, 4,000 forms; the query and the cookies keep 8,192 fields since 2026-12-22, the body cap, a compressed body that cannot be read in full) and then runs a query is reported once. It turns a silent gap into an event, and into a block for those who set it so. (Amended 2026-12-23: a request over the number of values or forms is read again and compared in full, for at most 50 ms, and is reported only when that was not enough.)
- **Compressed bodies** (`gzip`, `deflate`, `br`) are inflated before values are read, with the output capped at the body cap.
- **An occurrence that overlaps a harmless one is ignored** when every string and comment in the query is closed. This is what keeps `it''s` from being reported for the `'s` after its first quote.
- **`sqli.sink` stays `preview`.** The Postgres dialect now has the evidence D18 asks for. D15 also asks for a release in real traffic before promotion.

### Detectors and the replay suite (2026-12-19)

- **Two entry points per detector.** `looksLike...(value)` is the request layer: signatures, flag only. `detect...(argument, values)` is the sink layer: it answers whether a request value changed the structure of the argument. The second never uses the first, except for JNDI, where the lookup text is the whole attack.
- **One idea for every text sink.** The SQL check reports a value that does not stay inside one token. The shell and HTML checks are the same sentence with another tokenizer: for a shell, the tokens that are text are a plain word, the inside of single quotes and a run inside double quotes without `$`, a backtick or a backslash; for HTML, text, a comment, raw text and an attribute value.
- **MySQL does not get the two readings Postgres gets.** With the backslash setting unknown, Postgres queries are read both ways. For MySQL that would report every apostrophe a driver escaped, so the server default is assumed and the driver hook has to pass the SQL mode (D4 stands; this is a default, and it is in `limits.md`).
- **NoSQL and prototype pollution take request values with their names**, not candidates: the operator and the `__proto__` are in the name of a field.
- **A value rule is two rules under one id**, one per phase. A Node server learns the headers before the body; each rule looks at the values its phase brings, so nothing is reported twice.
- **Corpus format.** `corpus/attacks/<detector>.json` and `corpus/benign/<detector>.json`; see `corpus/README.md`. A case records what pengesa does today, including misses, so the detection rates quoted anywhere come out of the replay and a change in either direction fails a test.
- **Rule ids added**: the request rules listed under D15. `xss.reflected`, `ssti` and `jndi` have a sink check and no hook; they get a sink rule id when something calls them.
- **Not promoted.** MySQL and SQLite have the differential test and the external payload sets of D18, and no false-positive run on real applications, which waits for their driver hooks. Everything added here is `preview`.

### Rule packs (2026-12-19)

- **The default pack is a function of the installed versions.** `rulesFor({ next, reactServerDom })` in `packages/rules` leaves out the rule of a fixed vulnerability (D10). The rules package imports no Node builtin, so it cannot read `package.json` itself: the adapter or `doctor` passes the versions. Without them a rule runs as "unknown" and keeps to shapes that are an attack on every version.
- **D1's over-cap policy, as built.** "Block when the installed version is vulnerable, flag otherwise" needs a rule that can do two things, and a rule has one level. `cve.2025-55182` reports a reply past the inspection limit when the version is known to be vulnerable and says nothing otherwise; the stream scanner is what makes the case rare. A rule that could flag without blocking in block mode would need a change to `RuleMatch`.
- **Stream scanning is a scanner, not a rule phase.** `flightScanner()` takes chunks and keeps a few bytes of state. A `Rule` sees a normalised request; a stream does not fit that interface, and the hook that owns the stream calls the scanner directly. The body rule uses the same scanner on the captured body.
- **Every new rule is `preview`** (D15), including the CVE rules that D1 lists among the unambiguous shapes. They are promoted with the evidence of D18.
- **CVE-2025-55183 gets no rule and CVE-2026-29057 gets a flag-only one**; reasons in `limits.md`.
- **Bypass attempts live in `corpus/bypass/`**, replayed with everything else. `docs/bypass-log.md` is the summary.

### Builtin sinks (2026-12-19)

`child_process`, outbound connections and `fs` are hooked by `install()`, each on its own so that one failing leaves the others in place, followed by `module.syncBuiltinESMExports()` for code that imported the functions by name. `install(config, { hooks: { childProcess, outbound, fs } })` leaves one out.

- **`child_process`.** All six entry points are wrapped, because `execFile` and `execSync` reach `spawn` through references a patch cannot replace. `exec` calls the exported `execFile`, so only the outermost wrapper checks. The promise form that Node attaches for `util.promisify` holds the original function and is wrapped too. A line that goes to a shell is checked by the shell tokenizer; an argument array is checked for a request value that is a whole argument and reads as an option (`detectArgumentInjection`, reported under `shell.sink`). A block is thrown at the call (D16), for the callback forms as well.
- **Outbound, amending D2.** The check is at `net.Socket.prototype.connect`. A literal address is checked at once; a name has the resolver of that one connection wrapped, and only when a request value names the host, so the application's own connections are not touched at all. Three things were added to what the measurements section describes:
  - *Ports.* A request value that says its port names that port only. The `Host` header names this server in every request; on a developer's machine it reads `localhost:3000`, and without the port every connection to `localhost`, the database included, looked chosen by the client. A connection to the port the request came in on, on this machine, named only by the headers that name the site (`Host`, `X-Forwarded-Host`, `Origin`, `Referer`), is the application calling itself and is let through. Headers that describe the client (`X-Forwarded-For` and its kin) never name a target: Next writes the client address into the request headers of every request, and the first end-to-end run in block mode refused the application's own Postgres connection because of it.
  - *Redirects.* The whole-context mark is gone. When a host the request chose answers 3xx, the host of its `Location` is recorded for that request and counts as chosen by the request, with the original value kept for the event. It is read from `undici:request:headers` and `http.client.response.finish`.
  - *Reused sockets.* `node:http` requests are checked on the `socket` event, set up from `http.client.request.created`: it fires before anything is written to a kept-alive socket, where `http.client.request.start` fires after. The older channel remains as the fallback for Node before 22.12. undici requests are checked at `undici:client:sendHeaders`. The request context is taken when the request object is created, since it is written later from the socket's callbacks.
- **`fs`, as D2 says.** The hook returns after one length check unless the request holds a value with `..` in it or an absolute one. The path of the request URL is absolute in every request and does not count for that alone. `stat`, `access`, `exists` and `realpath` are not hooked. Measured on a Next page render, the cost is below the noise (`benchmarks.md`), so the hook stays in the defaults; it remains a preview, as its rule `path.sink` is.
- **A blocked response swallows late writes.** `res.end(await work())` reads `res.end` before the work runs, so making the methods inert is not enough: the original `end` is called after the 403, and its write-after-end error, emitted with no listener, would stop the process. A blocked response now has an `error` listener.
- **Rule ids.** Nothing new: `shell.sink`, `ssrf.sink` and `path.sink` existed. Hook names in the startup line and `doctor`: `child_process`, `net.connect`, `fs`.

### Database sinks (2026-12-19)

`install()` tries each driver on its own: `pg`, `mysql2`, `better-sqlite3`, postgres.js and `mongodb`. `guard()` takes an object of any of them. The table of what is patched and checked is in [`limits.md`](limits.md#database-drivers).

- **D2 amended: `guard()` patches the class of the object it is given**, for every driver except `pg`. A pool's connections, a transaction's scoped `sql` and a client's collections are objects of classes the application never sees; reading the class from the object (`Object.getPrototypeOf`) reaches the copy of the driver that is really in use, bundled or not, with one patch. For postgres.js and MongoDB the class is read from a query or a collection handle that is created and never used; neither costs a round trip. `pg` keeps the per-object patch from the vertical slice.
- **One class, two hooks.** A class patched by the automatic hook and passed to `guard()` carries both names, and a call through it counts for both. Without this, `guard:mysql2` would read "installed, not yet seen" for ever on an application where the automatic hook already worked, which is the wrong thing to say to someone who did what the documentation asks.
- **postgres.js is hooked at `Query.prototype.handle`**, not at `unsafe`. A fragment (`sql.unsafe(text)` inside a tagged template) is never run on its own, so a patch of `unsafe` would see it only out of context. At `handle` the whole text is known: version 4 builds it, and for version 3 it is rebuilt from the template with fragments in place. The class is not exported; its file is loaded by path with the application's `require`, which on Node 22.12 or later returns the same module instance an `import` gets.
- **`mysql2` blocks by callback when there is one and by throwing when there is not.** The pool passes a command object with no callback and wraps the call in `try`; the promise API always passes a callback. With a callback, the caller gets an emitter that emits `end`, because the pool releases its connection on that event: six blocked queries on a pool of two leave it usable (tested). `getConnection` callbacks are bound to the request that asked, as for `pg`.
- **The startup line groups the drivers that are not on disk** into one entry. Five separate "not on disk; use guard()" entries would tell most applications to do something about four drivers they do not use.
- **Tests.** `better-sqlite3`, `node:sqlite` and Drizzle run in `pnpm test` against real databases; `mysql2`, postgres.js and `mongodb` run there at the driver boundary (a blocked call never connects, a passing one reaches the connection error), and in `pnpm test:e2e` against MySQL 8.4, Postgres 17 and MongoDB 8 in Docker. The containers are started by helpers in `tests/support`, one per test file on a free port, like the differential tests; there is no compose file.
- **Rule ids.** Nothing new: `sqli.sink` and `nosqli.sink` existed. Hook names: `mysql2`, `better-sqlite3`, `postgres`, `mongodb`, and `guard:mysql2`, `guard:sqlite`, `guard:postgres`, `guard:mongodb` next to `guard:pg`.

### Next.js adapter (2026-12-19)

`pengesa/next` now has, next to `register()` and `guard()`: `withPengesa()` for `proxy.ts` / `middleware.ts`, `guardAction()` and `guardRoute()`. The Edge build (`edge-light` condition) has the same names and imports no Node code; the Next 15 fixture builds its Edge middleware from it with no Edge warning.

- **The default pack follows the installed Next.** `register()` reads the version of `next` from the application's `node_modules` with `createRequire` and passes it to `rulesFor()`, so the rule of a vulnerability the installed version has fixed is not loaded. On Next 16.5.3 `cve.2025-29927` is therefore absent and the header passes (it is harmless there); with the version rewritten to 15.2.2 in the built app the same header at depth five is refused at dispatch (end-to-end test). React's server runtime is vendored inside `next` without a version number, so `reactServerDom` stays unknown and its rules run in their "any version" form. Passing `rules` replaces the pack. On Edge the version cannot be read: `withPengesa(handler, config, { versions })` takes it.
- **The request layer now runs at dispatch by default on Next.** Before this lot `register()` passed no rules, so dispatch inspected nothing unless the user listed rules. The injection rules are previews and only flag, so in monitor mode and in block mode they add events and never refuse a request.
- **Block answer by client, amending D16.** A blocked request gets JSON (`{"error":"forbidden","code":"PENGESA_BLOCKED"}`) when the client asked for JSON, sent `next-action`, or the path is under `/api`; a short HTML page otherwise. The rule id is not in the answer, so a scanner cannot learn what to work around; it is in the event. `blockResponse` (install option, `withPengesa` option) replaces the answer; if it throws or returns nothing, the default is used. The same choice is made at dispatch, at a sink, in a guard and in the proxy. It lives in core (`blockedResponse`) because it has to run on Edge.
- **`withPengesa(handler?, config?, options?)`.** Builds an engine from the config at load time, so a bad config fails at startup as with `register()`. On a Node server, when a request context exists the request layer already ran at dispatch and only the handler is called; otherwise (Edge, or dispatch not hooked) it reads the request, the body from a clone up to `maxBytes` and only for textual types, and inspects it. Without a handler it returns `undefined`, which Next reads as "go on". The client address is unknown on Edge unless the app passes `clientIp` (D6).
- **Guards, D9.** `guardAction(schema?, action, options?)` and `guardRoute(handler, options?)`: origin check, then rate limit, then `auth`, then the Standard Schema. A refused origin is reported under a new stable rule id, `csrf.origin`; a rate limit under the existing `ratelimit`. Both go through the same path as a sink finding, so the allow list, the per-rule setting, the mode and the kill switch apply: in monitor mode a cross-site call is reported and runs. Schema and `auth` are the application's own rules and always apply. `Origin: null` is refused unless `null` is in `allowedOrigins` (CVE-2026-27978). A request with no `Origin` passes: it did not come from a page in a browser. `guardRoute` checks the origin for unsafe methods only.
- **Where dispatch did not run, the guard starts the context.** `guardRoute` reads the request (body from a clone), runs the request layer and runs the handler inside a context, so a block at a sink becomes a 403 instead of Next's 500. `guardAction` builds the request from Next's `headers()` and the action's arguments serialised as a JSON body, since an action receives no `Request`. Measured end to end with dispatch switched off (`hooks: { dispatch: false }`, new): on Next 16 and Next 15, an injection through a guarded route answers 403, through a guarded action never runs, and an unguarded route is not seen and is counted in `callsWithoutContext`.
- **Refusals in actions.** A refused action throws an error with a `code` (`PENGESA_BLOCKED`, `PENGESA_INVALID_INPUT` with `issues`, `PENGESA_UNAUTHORIZED`); with `onRefused` the action returns that function's value instead, which suits `useActionState`. In a route: 403 (block, origin, rate limit), 400 with the issues, 401.
- **Internal entry.** The adapters reach the runtime, `requestOf` and `reportSinkMatch` through `@pengesa/node/internal`, which the published `pengesa/node` does not re-export.
- **Fixtures.** `next16` gained `proxy.ts`, a guarded route and a guarded action (zod 4.6.7), and is built three ways in `pnpm test:e2e`: as before, with `cacheComponents` off, and as Next 15.5.31 (`next15` laid over it: middleware on Edge, no `proxy.ts`, TypeScript 5.9.3). Each of the two new builds runs with dispatch hooked and not hooked.


### Command line: init, doctor, replay (2026-12-19)

`pengesa init`, `pengesa doctor` and `pengesa replay` are written with Node's own `util.parseArgs` and nothing else, bundled into `dist/cli.js`.

- **`init` creates, never edits.** It detects the framework from `package.json` (Next first, then Fastify, Express, Hono, else plain Node), the package manager (`packageManager` field, then the lockfile) and the layout (`src/` when `app/` or `pages/` lives there). On Next it writes `instrumentation.ts` (or `.js`) with one `register()` call in monitor mode. On any other Node server it writes `pengesa.mjs`, loaded with `node --import ./pengesa.mjs`, and prints the new `start` script when the current one is a plain `node` call. A file that exists under any of its extensions is not touched: if it already mentions pengesa it is reported unchanged, otherwise the lines to add are printed. That is what makes a second run a no-op. `--dry-run` prints the files instead.
- **The proxy file is written only for Edge and function hosts (D9).** `init` adds `proxy.ts` (Next 16) or `middleware.ts` (Next 15) with `--edge`, or when it finds `vercel.json`, `.vercel/`, a `wrangler` config or `open-next.config.ts`. `--no-edge` overrides. An app on Next 16 that still has a `middleware` file keeps it: Next refuses both files at once.
- **`doctor` reads a status file the running app writes.** Hooks, "seen" counters and calls without a context exist only in the app's process; `doctor` runs in another one. `install()` therefore keeps a JSON snapshot (config as passed, resolved mode, `trustProxy`, rate limits, store, hooks, counters) in the temporary folder, under a name derived from the app's root folder, refreshed every two seconds when it changed. It is written by default in development only: production and test runners write nothing unless `PENGESA_STATUS_FILE` names a file (`doctor --status` reads it). Its own writes go through the `fs` functions as they were before the hook, so pengesa never reports its own call as "seen". A write that fails stops the writer after one error report.
- **What `doctor` checks.** The installed `next` (and `react-server-dom-*`) against the advisories that have a rule in the pack, from the same range table the rules use (`knownVulnerabilities` in `packages/rules`), with the release that fixes each. Other advisories are left to `npm audit` and the output says so. From the snapshot: each hook in the startup line's words, a driver not on disk only when `package.json` declares it, calls without a context, the mode and the kill switch, `trustProxy` against the requests seen (forwarded traffic with `trustProxy` off, `trustProxy: true`, a setting with no forwarded traffic), and a memory store behind rate limits. Exit code 1 on any warning.
- **`replay` answers "what would block if I switched".** It reads `.json`, `.jsonl` or a folder of them (the repository's corpus layout included), runs each request through the request layer and its sink call through the sink check with the user's config in `block` mode by default (`--mode` changes it). Per-rule settings and the allow list apply to both layers. Rate limits are left out, since replaying a file from one address would trip them. The config comes from `--config` (JSON or a module), else from the running app's snapshot, else the defaults. Exit code 1 when a case labelled benign would be blocked, so it can gate a deploy. With every sink rule still `preview`, a default config blocks nothing and the output says which rules would have to be set to `block`.
- **Request counters at dispatch.** Dispatch now counts requests and those with `X-Forwarded-For` (two map increments) for the `trustProxy` check.

### Express and Fastify adapters (2026-12-19)

- `pengesa(config)` from `pengesa/express` or `pengesa/fastify` calls `install()` and returns a middleware or a plugin. On Node, dispatch already starts the context and runs the request layer, so the adapter mostly passes requests on. It does that work itself only when dispatch was not hooked (`hooks.dispatch: false`), through the same code dispatch uses.
- The default rule pack for these servers is `serverRules`: protocol, probe and injection rules, without the Next and React CVE rules and without `protocol.internal-header`, whose headers mean something only to Next.
- A block at a sink writes the 403 itself, as everywhere else (D16). What the adapter adds is keeping the framework from treating the thrown error as a crash. Express: `pengesaErrors()`, an error middleware mounted last; without it, Express's final handler destroys the socket of a response already sent and can cut the 403 short. Fastify: an `onRoute` hook wraps each handler added after the plugin, so a block already answered ends quietly instead of being logged at error level. A sync handler stays sync.
- Fastify reads the body from stream events, whose callbacks run outside the request's async context. A `preHandler` hook puts the context back before the handler, or a POST handler would reach the sinks with no context. Express's `express.json()` keeps it (raw-body binds its callback), which the tests check.
- The plugin sets `Symbol.for('skip-override')` itself, as `fastify-plugin` does, so the published package keeps zero dependencies.
- Types are written against `node:http` and a few structural shapes, not `@types/express` or Fastify's types, so neither is pulled into the user's app and one declaration fits both majors.
- NestJS is a recipe: `examples/nest`, on the Express adapter, with a global exception filter that hands blocks to `pengesaErrors()`, because Nest catches handler errors before Express's error middleware.


### Hono, the Fetch entry and shared stores (2026-12-19)

- `pengesa/fetch` is a private package of its own (`packages/fetch`), Edge-safe like core. `pengesa(config)` builds a guard once at startup with three uses: `check(request, address)` returns the 403 to send or nothing, `inspect` returns the decision, and `fetch(request)` returns a `fetch` that refuses a non-public host a value of that request named. Reading a Fetch request (from a clone, textual types only, up to `maxBytes`) and answering a block moved here from the Next adapter, which now imports them, so the two cannot drift.
- On runtimes without Node sockets there is no connect-level check (D2), so the outbound check is a wrapper the app applies where a request value can steer a call. It classes the host by its text, with no DNS lookup. It is opt-in by design: replacing the global `fetch` is what D2 rejected on Node, and on Workers most private ranges are unreachable anyway.
- `pengesa/hono` has two builds behind one import. The `bun`, `deno`, `workerd` and `edge-light` conditions get the Edge build: the request layer, `safeFetch(c)` and an `onError` handler. `node` gets the Node build, which also calls `install()`; dispatch then does the work and the middleware only passes requests on, as with Express. With dispatch not hooked, the middleware runs the request layer and starts the sink context itself, handing over the body it read so the sinks see body values.
- Bun and Deno take the Edge build on purpose. Both emulate parts of `node:http` and `AsyncLocalStorage`, but neither runs a Hono app through a Node `http.Server` (`Bun.serve`, `Deno.serve`), so dispatch would never fire and hooks would be reported as installed and never seen.
- The client address comes from what each runtime vouches for: `cf-connecting-ip` on Workers only (Cloudflare overwrites it), the socket peer on Node, Bun and Deno (so `trustProxy` applies). `clientIp(c)` overrides it.
- Hono catches a handler's error before any middleware sees it, so `pengesaErrors()` goes to `app.onError`, as Express's does to `app.use`. Without it a block is logged as a crash; on Node the 403 is still written by the sink.
- Stores (D7): `RedisStore` (ioredis or node-redis, told apart by their method names), `UpstashStore` (REST pipeline, one HTTP request per hit) and `KvStore` (Workers KV). Redis and Upstash keep one hash per key with one field per fixed window, incremented with `HINCRBY`, so concurrent instances never lose a hit; the key expires two windows after its last window opened, and the field no window reads is deleted when a new one opens. KV has no atomic increment and propagates writes in up to a minute: it is documented as best effort. The client or binding is the app's, so the published package still has no dependency. Exported from `pengesa/stores`.
- Kill switch on Deno: reading `PENGESA_MODE` without env permission throws under `--no-prompt` and prompts the user otherwise. The variable is now read only when `Deno.permissions` says access is granted; without it the kill switch is off, which is what the user chose.
- Recipes on `pengesa/fetch`, each built and attacked by `packages/fetch/test/e2e/recipes.e2e.ts`: SvelteKit (`handle` in `hooks.server`), React Router (root `middleware`, plus a splat route, because middleware runs only when some route matches), Nuxt (a Nitro server middleware) and Astro (`onRequest`, with on-demand rendering).

### Event sinks, dashboard and report (2026-12-19)

- Sinks other than stdout queue and send in the background (`batchSink`): `write` pushes to a bounded queue and returns, one batch is in flight at a time, and past `maxQueue` (1000) new events are dropped and counted, with one `PENGESA_SINK` report per flush. A slow or dead endpoint therefore costs a bounded amount of memory and never a millisecond of request time. A failed batch is reported, not retried: a retry loop is how a logging outage becomes a memory leak.
- `webhookSink` posts `{ schema, events }`; `slackSink` and `discordSink` post a few short lines per batch, with Slack's `<`, `>` and `&` escaped and Discord mentions switched off, because the text is attacker-controlled. They are Edge-safe and exported from `pengesa`. `fileSink` (Node, from `pengesa/node`) appends the same `{"pengesa": event}` lines as stdout, so every reader takes either, rotates by renaming (`events.jsonl.1` ...), and creates the file owner-only.
- The event schema did not change. The sink a finding came from is already in its reason (`... (pg)`), which the dashboard shows.
- `pengesa dashboard` reads JSON Lines files (default `.pengesa/events.jsonl`, or a saved stdout log) and follows them by polling, since rotation is a rename and file watchers miss renames on some systems. A new inode or a smaller file means start again from the top. `--ingest` adds `POST /ingest` for `webhookSink`, guarded by a bearer secret compared in constant time; requests carrying `Origin` are refused so a web page cannot post fake events.
- The page is rendered on the server through one escaping template tag; the only script re-fetches the server-rendered markup when the live stream says something changed, so event data never reaches script as data. The page policy allows only the page's own nonce'd script and style. The server listens on 127.0.0.1 and answers only a loopback `Host`, which stops DNS rebinding. The chart is SVG attributes, not inline styles, which the policy forbids.
- `pengesa report` writes Markdown for a period (`--since 7d` by default). Every event value goes through one function that makes it an inline code span no payload can leave: backticks become a look-alike, pipes are escaped, newlines flattened.
- Allow snippets are narrow on purpose: one path and the rules that matched, never a bare `{ path }` that would turn every rule off there.

### AI tooling (2026-12-19)

- `pengesa/ai` holds the providers, the redaction pass and the prompts; `pengesa ai explain|triage|suggest|report` in the CLI is the only caller. Nothing in core, node, the adapters or the rules imports it (the boundary test fails the build otherwise), so no model call can sit in the request path.
- Two request shapes cover every provider: the Anthropic Messages API (`POST /v1/messages`, `anthropic-version: 2026-10-21`, default model `claude-opus-5-5`, from the provider's current documentation) and the OpenAI chat completions API, which OpenAI, Ollama and most local servers and gateways speak. Plain `fetch`, no SDK: the published package keeps zero dependencies. For OpenAI-compatible servers there is no default model; model names differ on every server and a guessed one would fail or silently pick something else.
- Attack payloads may trip a provider's safety classifier. On the Anthropic models that accept it, requests carry `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`), so a declined request is re-run on a fallback model inside the same call; a refusal that remains is reported as such, not as an empty answer.
- Redaction before anything leaves the machine, on top of the event redaction (D5): token shapes, credentials in query strings, emails (by a linear scan from each `@`; the usual regular expression backtracks quadratically on payload-shaped input and the ReDoS test caught it), strings of 40 or more token characters, and client addresses replaced by `client-1`, `client-2`... so the model can still tell repeat clients apart. `--dry-run` prints the exact request with keys masked and needs no key.
- Prompt injection: events are passed inside `<events>` as one JSON object per line with `<` escaped, so a payload cannot close the block, and the instructions say the block is data. The defence that matters is downstream: `triage` and `suggest` answers are parsed into a fixed shape and anything else is dropped; `suggest` takes only a verdict from the model and builds the config change itself from the event (a narrow allow entry, `'block'` for a preview rule that only reported, or block mode). Free text from the model is printed with control characters removed, since escape sequences in a terminal can rewrite the screen.
- `ai suggest` proposes; it never edits a file. Writing the change is the human's step.

### Parity amendments (2026-12-20)

- Rule levels: rules that only apply a list or limit the user wrote (`user.deny`, `ip.restrict`, `ua.deny`, `outbound.deny`) ship `stable`, since they do nothing until configured. Rules that judge a value (`code.sink`, `code.request`, `tenant.sink`, `wave.scan`) ship `preview`.
- New rule ids: `user.deny`, `ip.restrict`, `ua.deny`, `wave.scan`, `outbound.deny`, `code.sink`, `code.request`, `tenant.sink`.
- `shell.deny` (2026-12-23) applies a list too, and ships `preview`: the list of programs is read out of lines written for a shell, so it can be wrong about one, and it has not run in applications other than those of `docs/benchmarks.md`.
- Rate-limit refusals answer 429 with `Retry-After` and the IETF `RateLimit` headers; other blocks keep 403. A custom `blockResponse` receives the status and headers.
- `setUser({ id })` and `setTenant(id)` attach identity to the request context (Node). Events carry only `user.id`. `deny.users` is checked at `setUser` and at each sink, since the request layer runs before the app knows the user.
- Tenant checks never block on SQL the parser cannot follow: `reason: unsure`, report only.
- Attack waves and `waves.block` are per instance and in memory, for the reason D17 gives against a shared ban list.
- The routes inventory stores names and JSON types, never values, bounded to 500 routes and 50 keys per route.

## D20. Rules of one application live in that application, as code

*Added 2026-12-22, after the measurements in [`forge-results.md`](forge-results.md).*

The built-in rules stop none of the 22 holes planted in the two test apps, and never will: each hole is a rule that only its app has. So an application can bring its own checks. A detector (`defineDetector`) runs at one place (the request, or a SQL, MongoDB, shell, file or outbound call), on the routes it names, and says why a call is wrong.

- **The app owns it.** It is a file of the app's repository, reviewed and versioned with the code it protects. Its id starts with `app.`, which no built-in rule may use.
- **It is a preview rule.** It reports until the app sets it to `block` by name, like every rule that judges a value (D2, D5).
- **It is plain, synchronous code.** It cannot wait for a database, a network or a model. If it throws, the request goes through and the error is reported.
- **An app with no detector pays nothing** and behaves as before.
- **It never replaces the fix.** A detector that finds a hole found a line to correct. The report and the guide give the correction first.

Options weighed and set aside:

- **A configuration language**, as in a WAF. It would be safe to load from anywhere, but every rule that needs two values and a comparison would grow the language, and nobody has tests, types or a debugger for it.
- **Learning what is normal from traffic**, and refusing the rest. It works from the first day only on an app that is never attacked while it learns, and a rare legitimate request looks the same as an attack. What was seen (`pengesa routes --shapes`) is given to the person who writes the detector, and decides nothing.
- **A model that judges requests as they come.** Tried and dropped: see D11.

What it costs: a detector is as right as the person who wrote it. A wrong rule in block mode refuses real users, which is what D21 is about. A detector sees the call and not the answer, so one row of somebody else, read by a query that does not name an owner, is seen only as a query without an owner.

## D21. No proof, no detector

*Added 2026-12-22.*

A check for one app is written fast, often by a coding agent, and read by few people. "It looks right" is not enough to put it in front of users. `pengesa forge check` keeps a detector only when:

1. it catches each of its attack cases, two at least;
2. it lets through each of its normal cases, and five at least reach its check;
3. at least one attack gets past every built-in rule in block mode and the other detectors, so it adds something;
4. its files only compute: no network, file, process, timer or code made from text.

`forge check --changed` compares the ways into the app with the ones that were locked, and asks about each new one: a detector that names it, or a written reason why it needs none.

Reason: D18 asks for evidence that the author did not write. Here the author writes the cases too, so the proof is weaker, and the docs say so: it shows that the detector does what its cases say, not that the rule is true or that the cases are the ones that matter. The limits of the idea are measured on an app that nobody tuned on: 6 of 10 attacks stopped, 10 of 10 normal visits served.

The fourth check reads the words of the files before anything runs. It is a guard against mistakes, not a sandbox. A detector is reviewed like any other code of the app.
