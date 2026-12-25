# Threat model

What pengesa is built to stop, which layer does it, and what it leaves alone. Built from the CISA Known Exploited Vulnerabilities catalogue (version 2026.12.18, 1,861 entries), the security advisories of `vercel/next.js` and `facebook/react` published from 2025-03 to 2026-12-15, and the OWASP Top 10:2025.

The layers are the ones in `docs/design.md`:

- **Request**: at HTTP dispatch on Node, in proxy/middleware on Edge. Blocks only unambiguous shapes.
- **Sink**: at the query, command, file access or outbound connection. Node only.
- **Developer**: helpers the app author calls (`guardAction`, `guardRoute`).
- **Doctor**: `pengesa doctor` warns; nothing is blocked.

## Who attacks

1. **Automated scanners and botnets.** Almost all traffic an ordinary app sees. They probe known paths, replay public exploits within hours of disclosure, and stuff credentials. No knowledge of the app.
2. **Opportunistic exploiters of a fresh CVE.** They know the framework, not the app. React2Shell was mass-exploited within days and is still in use a year later.
3. **A person targeting this app.** Reads responses, adapts payloads, tries encodings. The sink layer is built for this one; the request layer is not expected to hold.
4. **Out of scope:** an attacker who already runs code in the process, an insider, and anyone upstream in the supply chain.

## What is being exploited

From CISA KEV, entries that concern this ecosystem:

| CVE | Added to KEV | What | Pengesa |
|---|---|---|---|
| CVE-2025-55182 | 2025-12-05 | React Server Components RCE ("React2Shell"), known ransomware use | request rule `cve.2025-55182`, on Edge only: a Node server does not run it |
| CVE-2025-29927 | 2026-12-16 | Next.js middleware authorization bypass | request rule `cve.2025-29927`, at dispatch |
| CVE-2025-31125, CVE-2026-140097 | 2026-01-22, 2026-12-11 | Vite dev server file disclosure and code injection | not covered: a dev server exposed to the network |
| CVE-2025-11953 | 2026-02-05 | React Native CLI dev server command injection | not covered: dev tooling |
| CVE-2025-68613 | 2026-03-11 | n8n expression evaluation RCE | not covered: product-specific |
| CVE-2021-21315 | 2022-01-18 | `systeminformation` command injection | sink rule `shell.sink` if the app passes request input to it |
| CVE-2019-10758 | 2021-12-10 | mongo-express RCE | not covered: product-specific |

CVE-2025-66478 was rejected as a duplicate of CVE-2025-55182. It is never used as a rule id.

Two lessons from this list shape the design. CVE-2025-29927 entered KEV twenty-one months after its fix, so old bugs stay live and version checks matter. And both Next.js entries are ones a cloud WAF handled badly: one was bypassed by padding the body past the inspection cap, the other skips the very middleware a naive rule would live in.

## Next.js and React advisories, 2025-03 to 2026-12

Eighty-seven advisories are published on `vercel/next.js`. Grouped by what an in-app layer can do about them:

### Request rule possible (a request-visible shape exists)

| Advisory | What | Rule |
|---|---|---|
| CVE-2025-55182 ([GHSA-9qr9-h5gf-34mp](https://github.com/vercel/next.js/security/advisories/GHSA-9qr9-h5gf-34mp)) | RSC Flight deserialization RCE | `cve.2025-55182`, stream-scanned, never capped |
| CVE-2025-29927 ([GHSA-f82v-jwr5-mffw](https://github.com/vercel/next.js/security/advisories/GHSA-f82v-jwr5-mffw)) | `x-middleware-subrequest` from outside | `cve.2025-29927` |
| CVE-2025-55183 ([GHSA-w37m-7fhw-fmv9](https://github.com/vercel/next.js/security/advisories/GHSA-w37m-7fhw-fmv9)) | Server Function source disclosure by crafted request | no rule: no shape found that legitimate server action calls lack; doctor warning |
| CVE-2026-27978 ([GHSA-mq59-m269-xvcx](https://github.com/vercel/next.js/security/advisories/GHSA-mq59-m269-xvcx)) | `Origin: null` passes the Server Action CSRF check | `guardAction` treats `null` as cross-origin on every version |
| CVE-2026-29057 ([GHSA-ggv3-7p47-pfv8](https://github.com/vercel/next.js/security/advisories/GHSA-ggv3-7p47-pfv8)) | request smuggling through rewrites (`DELETE`/`OPTIONS` with chunked body) | `cve.2026-29057`, flags only |
| CVE-2026-44573 ([GHSA-36qx-fr4f-26g5](https://github.com/vercel/next.js/security/advisories/GHSA-36qx-fr4f-26g5)), CVE-2026-44575, CVE-2026-45109, CVE-2026-44574, CVE-2026-64642, CVE-2026-154809 | middleware/proxy bypass through data routes, `.rsc` and segment-prefetch variants, route-parameter injection, i18n, duplicate query parameters | see "The middleware-bypass class" |
| Framework-internal headers arriving from the network (`x-middleware-invoke`, `x-invoke-path`, `x-now-route-matches` and similar) | several of the bypasses above rely on them | `protocol.internal-header`, preview |

Each candidate becomes a rule only after its public proof of concept is reduced to a shape and the rule passes the corpus. Until then it is a doctor warning.

### Doctor warning only (no request shape a rule could match safely)

| Advisory | What |
|---|---|
| CVE-2026-126187 ([GHSA-xqc2-xf4c-x3h3](https://github.com/facebook/react/security/advisories/GHSA-xqc2-xf4c-x3h3)), [GHSA-673q-mjm6-r5xr](https://github.com/vercel/next.js/security/advisories/GHSA-673q-mjm6-r5xr) | second RSC RCE, October 2026: responses that carry several typed arrays and an attacker-controlled value |
| CVE-2026-96889, GHSA-2xp9-vwfh-vxw4 | RCE in the image optimizer through SVG and AVIF decoders (`sharp`, `libheif`) |
| CVE-2026-94545 | RCE in `next/og` `ImageResponse` with attacker-controlled SVG content |
| CVE-2026-75604 | RCE on Windows-hosted servers |
| CVE-2026-154808 | custom `distDir` inside `public/` exposes the Server Action encryption key |
| CVE-2026-154798 | platform credential disclosure through Server Action redirect chains on Vercel |
| CVE-2025-55184, CVE-2025-67779, CVE-2026-23864, CVE-2026-23869, CVE-2026-23870, CVE-2026-44907, CVE-2026-130165, CVE-2026-64641 | denial of service in Server Components and Server Functions |
| the cache poisoning and cache leak advisories of 2026 (`use cache`, SSG/ISR, RSC cache-busting) | wrong content served to other users |

For all of these the fix is an upgrade. `doctor` reads the installed `next`, `react-server-dom-*` and `sharp` versions and says so. Pengesa makes no claim to stop them.

### Partly covered by the sink layer

| Advisory | What | Coverage |
|---|---|---|
| CVE-2026-64649, CVE-2026-44578, CVE-2025-57822 | SSRF through Server Action forwarding, WebSocket upgrades, middleware redirects | `ssrf.sink` sees the connection whoever opens it, so a private or metadata address is refused. It only acts inside a request context and only when the destination traces to request input |
| CVE-2026-94483, CVE-2026-64645 | SSRF through the image optimizer and through rewrites with a request-controlled hostname | same |

### The middleware-bypass class

Since March 2025, Next.js has published at least eight advisories in which middleware or proxy does not run for a request it should have matched: CVE-2025-29927, CVE-2026-44573, CVE-2026-44574, CVE-2026-44575, CVE-2026-45109, CVE-2026-64642, CVE-2026-154809, plus the cache-poisoned redirect CVE-2026-44572. It is the most repeated bug shape in the framework.

Consequences for pengesa:

- On Node, the request layer runs at HTTP dispatch, before Next's router. Nothing in this class can skip it.
- On Edge, the request layer lives in the same middleware and inherits every bug in the class. This is a stated limit, and the support table marks Edge as "request layer, subject to framework matcher bugs".
- Apps that do authorization in middleware are exposed whatever pengesa does. `doctor` warns when the installed version is in a vulnerable range, and the docs repeat Next's own advice: check authorization in the data path.

## Attack classes and coverage

| Attack | Layer | Rule | Notes |
|---|---|---|---|
| SQL injection | sink | `sqli.sink` | blocks when a request value changes the token structure of the query |
| SQL the tokenizer cannot classify, containing request input | sink | `sqli.sink.unparsed` | preview until measured on real apps |
| NoSQL operator injection | sink | `nosqli.sink` | request value becomes an operator object (`$ne`, `$where`, Prisma's `not`) in a filter |
| Shell command injection | sink | `shell.sink` | request value adds operators, substitutions or arguments to a command line |
| A program started after a hole in the framework let code run | sink | `shell.deny` | with `commands.allow`: any program not on the list. Nothing of the request has to match. Does not hold against code that unhooks pengesa |
| Path traversal, absolute path injection | sink | `path.sink` | preview: `fs` is on the framework's hot path. After `join`/`resolve`, found when at most two names follow the climb (`limits.md`, File paths) |
| SSRF to private, loopback, link-local and metadata addresses | sink | `ssrf.sink` | decided on the address dialled, so DNS rebinding and redirects are covered |
| Known-CVE exploit shapes | request | `cve.*` | act when the installed version is vulnerable |
| Framework-internal headers from outside | request | `protocol.internal-header` | |
| Scanner and secret probes (`/.env`, `/.git/config`, `/wp-login.php`, backup files) | request | `probe.*` | unambiguous on an app that does not serve them |
| Brute force, credential stuffing, scraping by volume | request | rate limits | keyed on an IP that is never guessed |
| Cross-site Server Action or route call | developer | `guardAction`, `guardRoute` origin check | |
| Malformed or oversized input to an action | developer | schema validation | |
| Reflected XSS payloads in a request | request | `xss.reflected` | flags only; never blocks |
| Generic injection strings in a request | request | `sqli.request`, `shell.request` | flag only and attach the values to the context for the sink |
| Prototype pollution through JSON keys (`__proto__`, `constructor.prototype`) | request | `proto.pollution` | preview |
| HTTP protocol abuse (conflicting `Content-Length`/`Transfer-Encoding`, method override headers) | request | `protocol.*` | where Node's parser still lets it through |

## Not covered

Stated here and in `docs/limits.md`, because a security tool that implies more than it does is dangerous.

| What | Why |
|---|---|
| Broken access control, IDOR (OWASP A01) | needs to know who may see what; only the app knows. Partly covered when configured: `tenant` reports SQL queries not scoped to the current tenant, or run while the row-level security of Postgres was told another tenant, or none (`tenant.sink`, preview), and a [detector](guides/forge.md) of the app can check a rule of its own. On an app kept aside, such detectors stopped 6 of 10 planted attacks ([`forge-results.md`](forge-results.md)) |
| Business logic abuse (A06) | same, and same partial answer: detectors |
| Security misconfiguration (A02) | `doctor` catches a few cases (vulnerable versions, proxy trust); the rest is the app's |
| Supply-chain compromise (A03, A08) | a malicious dependency runs with the process's rights and can unhook anything |
| Cryptographic failures (A04) | not visible to a request or sink check |
| Authentication design (A07) | rate limits slow guessing; they do not make a weak scheme strong |
| Stored XSS, output encoding | the fix is in the template |
| Volumetric DDoS | has to be stopped before the process |
| Denial of service through framework or decoder bugs | upgrade |
| Second-order injection, unless marked | the stored value has no request context when it is used; `untrusted()` in a request or a `guardJob()` makes it one, and nothing else does. `guardTool()` does both for what a model sends to a tool |
| Secrets in the repository or the client bundle | not a runtime matter |
| Anything on a runtime with no sink layer | Edge and Workers have the request layer only |

Against A09 (logging and alerting failures) pengesa helps directly: every decision is an event. Against A10 (mishandling of exceptional conditions) it must not make things worse: it fails open, and a block is an ordinary error with a `code`.

## How the technique itself is bypassed

Each of these is a test class in the corpus and an entry in the public bypass log.

1. **Padding past an inspection cap.** How React2Shell exploits got past cloud WAFs. CVE rules scan the whole body as a stream. Where that is impossible, the rule's over-cap policy applies: block when the installed version is vulnerable, flag otherwise. At a sink, a request with more values than are kept is compared in full with the call, for a bounded time; what is past the size cap or that time is reported as `input.untracked`.
2. **Skipping the middleware.** See the class above. The request layer is not in middleware on Node.
3. **Transformed input.** The sink check looks for a request value inside the sink argument. If the app decodes, re-encodes, lowercases, splits or concatenates on the way, the match can be missed. The sink layer also matches the common transforms of each value (URL-decoded, base64-decoded, JSON-unwrapped, case-folded, trimmed). Beyond those it is a documented limit with examples.
4. **Split payloads.** Two parameters that are harmless alone and join into an injection. The token comparison is run per value and for the values together when more than one appears in the same sink argument.
5. **Short payloads.** A one-character value is never judged: too many false matches. Structure that can be changed with one character (a lone quote that breaks a query) produces a database error, not an injection, and is left alone.
6. **Tokenizer disagreement.** The database reads the query differently from the tokenizer: MySQL conditional comments and `NO_BACKSLASH_ESCAPES`, Postgres dollar quoting and `E''` strings, SQLite's tolerance of an unclosed comment. The differential test against the real engines exists for this. When the tokenizer cannot classify a query that contains request input, `sqli.sink.unparsed` fires.
7. **Context loss.** A sink reached with no request context does nothing. Known causes: batching layers such as DataLoader, job queues, worker threads, callbacks registered before the request. `doctor` reports how many sink calls ran without a context. A job run through `guardJob()` has a context of its own, but it checks only what was marked `untrusted()` in it.
8. **A sink that is not hooked.** A bundled driver, an unsupported driver, a native addon. The hook is reported active only after a real call passed through it, and `guard()` is the fix.
9. **Unhooking.** Code execution inside the process can remove every hook. Pengesa is not a sandbox.
10. **Spoofed client address.** Rate limits keyed on `X-Forwarded-For` are bypassed by changing the header. The IP comes from the platform or the socket unless `trustProxy` is set.
11. **Poisoning the allow path.** An attacker who can make a legitimate-looking request be flagged does no harm in monitor mode. In block mode, only stable rules block.
12. **Log injection and secret capture.** Attack payloads end up in events. Events are JSON-encoded, truncated and redacted, and anything that renders them (dashboard, report, model prompt) treats them as untrusted data.
