# Search

One subject for each page, chosen before its title. `pnpm test:built` compares this table with the
built pages, so a title changes here and in the page together. The titles and descriptions of
the documents are in `content/docs-nav.json`, those of the other pages in `lib/seo/own.ts`.
An article has its own in its first lines, and is not listed.

- A title has at most 60 characters with ` · pengesa` behind it, a description 50 to 160.
- The phrases are how people ask. Those about SQL injection, SSRF, who owns a record, runtime
  protection, the middleware bypass and the playground were tried in a search engine on
  2026-12-22: the results answer the same question as the page. The others were not tried.
  Nobody measured how often any of them is searched.
- Where the first results are the makers of the framework or OWASP, we answer the narrow question
  (this rule id, this package, this version) and not the wide one.

| Page | Question | Main phrase | Title | Description |
|---|---|---|---|---|
| `/` | What is pengesa, and what does it do? | Node.js runtime security, open source | pengesa: security inside your Node app | pengesa runs inside a Node web app and stops attacks at the dangerous call: the query, the command, the file, the connection. |
| `/playground` | Can I see an SQL injection happen, and be stopped? | SQL injection playground | SQL injection playground, in your browser | Type a value, see the SQL query it makes on Postgres, MySQL or SQLite, and see where it stops being a value. |
| `/docs` | Where do I start? | protect a Node.js app | Documentation: protect a Node app | Where to start with pengesa: protect an app in five minutes, write rules of your own, or let a coding agent do it. |
| `/docs/quick-start` | How do I install it? | pengesa install | Quick start: install pengesa in a Node app | Install pengesa in a Next.js, Express, Fastify, Hono or Koa app, check that its hooks work, and read the first report. |
| `/docs/guides/monitor-to-block` | How do I start blocking without breaking my app? | monitor mode to block mode | From monitor to block without breaking an app | The steps from watching to blocking, in the order that breaks nothing, and how to go back. |
| `/docs/guides/configuration` | Which options are there? | pengesa configuration | Configuration: every option and its default | Every option of pengesa, with its default and the reason for it: rules, rate limits, deny lists, tenants, outbound hosts. |
| `/docs/guides/next` | How do I protect server actions and route handlers? | secure Next.js server actions | Secure Next.js server actions and routes | Protect a Next.js 15 or 16 app: route handlers, server actions, bundled database drivers and the Edge runtime. |
| `/docs/guides/express` | How do I protect an Express or NestJS app? | Express security middleware | Express and NestJS security middleware | Protect an Express 4 or 5 app, or a NestJS app, in the code or with a preload file. |
| `/docs/guides/fastify` | How do I protect a Fastify app? | Fastify security plugin | Fastify security plugin | Protect a Fastify 4 or 5 app on Node with one plugin: where to register it, and what it changes in how Fastify handles a block. |
| `/docs/guides/hono` | How do I protect a Hono app? | Hono security middleware | Hono security middleware | Protect a Hono app on Node, Cloudflare Workers, Bun or Deno: what each runtime can check, and safe outbound calls. |
| `/docs/guides/koa` | How do I protect a Koa app? | Koa security middleware | Koa security middleware | Protect a Koa 2 or 3 app on Node with one middleware or a preload file, and wrap a bundled database driver. |
| `/docs/guides/fetch` | Does it work with my framework, which is not listed? | SvelteKit security, Nuxt security | SvelteKit, Nuxt, Astro and Workers security | Protect SvelteKit, React Router, Nuxt, Astro, Cloudflare Workers, or any server that takes a Request. |
| `/docs/guides/forge` | How do I stop what only my app forbids? | business logic security rules | Forge: security rules for your own app | Map the ways into your app, write a detector for a rule only your app has, and prove that it works. |
| `/docs/guides/recipes` | How do I check that a user owns a record? | prevent IDOR in Node.js | Recipes: check who owns a record, and more | Ten complete detectors to copy, with the cases that prove them: ownership, prices, roles, coupons, tenants and more. |
| `/docs/guides/detectors` | How do I write a detector? | custom security rule Node.js | Write a security detector for your app | The ready-made detectors of pengesa, and how to write one for your own app. |
| `/docs/guides/skills` | Can my coding agent set this up? | security skills for coding agents | Security skills for coding agents | The five skills that teach a coding agent to set pengesa up and write detectors: what to ask, what each writes and costs. |
| `/docs/guides/events-and-dashboard` | Where do I read what was reported? | security events dashboard Node.js | Security events, dashboard and report | Where events go, how to read them in the dashboard and the report, and the list of routes your app serves. |
| `/docs/guides/tools` | How do I protect a tool a model calls? | MCP server security Node.js | Secure MCP servers and AI tools in Node.js | Check what a model sends to a tool before it reaches a command, a query or a file, and keep stdout for the MCP protocol. |
| `/docs/guides/rate-limit-stores` | How do I count requests across servers? | rate limiting Node.js Redis | Rate limiting in Node: memory, Redis, KV | Count requests in memory, Redis, Upstash or Workers KV, or in a store of your own. |
| `/docs/guides/troubleshooting` | Why is nothing reported, or a user blocked? | pengesa troubleshooting | Troubleshooting: no report, or a user blocked | Nothing is reported, a detector is refused, or a normal user was blocked: what to look at first. |
| `/docs/guides/ai` | Can a model sort the events? | explain security events with AI | Explain security events with a model | Let a language model explain and sort events. Optional, and never in the path of a request. |
| `/docs/rules` | What does this rule id mean? | pengesa rules | Every rule id and what it means | Every rule id that pengesa can report, what it looks at, and its level. |
| `/cve` | Which known vulnerabilities does it cover? | Next.js vulnerabilities | Next.js and React vulnerabilities covered | The vulnerabilities of Next.js and React that pengesa has a rule for: open versions, the fix, and what to do until then. |
| `/docs/reference/cli` | Which commands are there? | npx pengesa | Command line reference | Every command of npx pengesa, with its options and its exit codes, for your terminal and your CI. |
| `/docs/reference/api` | What does the package export? | pengesa API | API reference | Every name that the pengesa package exports, by entry point: adapters, detectors, event sinks, stores and AI tools. |
| `/docs/limits` | What does it miss? | pengesa limits | Limits: what pengesa does not catch | What pengesa does not catch, one case at a time. Read it before you rely on a layer. |
| `/docs/benchmarks` | How was it measured? | SQL injection detection false positives | Measurements: misses, false reports, cost | How often the SQL check agrees with real databases, false reports on real apps, and the cost of a request. |
| `/docs/forge-results` | Do detectors written by agents work? | AI generated security rules results | What detectors written by agents stopped | What detectors written by coding agents stopped and missed on three apps. |
| `/docs/threat-model` | What is it built to stop? | threat model Node.js app | Threat model: what is defended, and how | What pengesa is built to stop, which layer does it, and what it leaves alone. |
| `/docs/design` | Why is it built this way? | pengesa design | Design decisions and their reasons | The decisions behind pengesa, each with its reason: three layers, monitor by default, failing open, no guessed client address. |
| `/docs/roadmap` | What is missing on purpose? | pengesa roadmap | Roadmap: what is left out, and why | What the first version of pengesa leaves out on purpose, what was tried and dropped, and the candidates for later. |
| `/docs/rules/sqli.sink` | My log says sqli.sink: is it an attack? | sqli.sink, prevent SQL injection Node.js | sqli.sink: a value changed a SQL query | A value of a request changed a SQL query: how to tell an attack from a mistake, how to fix the query, and how to block it. |
| `/docs/rules/nosqli.sink` | My log says nosqli.sink: is it an attack? | nosqli.sink, MongoDB operator injection | nosqli.sink: MongoDB and Prisma operator injection | A request added an operator such as $ne to a MongoDB or Prisma filter: what it means, how to fix the route, and how to block it. |
| `/docs/rules/shell.sink` | My log says shell.sink: is it an attack? | shell.sink, command injection Node.js | shell.sink: a value changed a shell command | A value of a request changed a shell command: how to tell if it is an attack, what to check, and how to fix the call. |
| `/docs/rules/path.sink` | My log says path.sink: is it an attack? | path.sink, path traversal Node.js | path.sink: path traversal in Node | A value of a request led out of a folder: how to tell if it is path traversal, and how to open files safely in Node. |
| `/docs/rules/ssrf.sink` | My log says ssrf.sink: is it an attack? | ssrf.sink, SSRF protection Node.js | ssrf.sink: SSRF in Node, found and fixed | A value of a request chose a connection inside your network (SSRF): what to check now, and how to fix the call. |
| `/docs/rules/code.sink` | My log says code.sink: is it an attack? | code.sink, code injection Node.js | code.sink: a value became JavaScript code | A value of a request became JavaScript code in Function or vm: what to check now, and how to do without it. |
| `/docs/rules/tenant.sink` | My log says tenant.sink: did data leak? | tenant.sink, tenant isolation SQL | tenant.sink: a query without its account | A query ran without the account of the request: how to tell a real leak from a query that spans accounts. |
| `/docs/rules/outbound.deny` | Why was a connection refused? | outbound.deny | outbound.deny: a host that is not listed | The app connected to a host that is not on your list: how to find the code that did it, and what to do. |
| `/docs/rules/shell.deny` | Why was a program refused? | shell.deny, child_process allow list | shell.deny: a program that is not listed | The app was about to start a program that is not on your list: how to tell an exploit from your own code, and what to do. |
| `/docs/rules/input.untracked` | What does input.untracked mean? | input.untracked | input.untracked: a request too large | A request was too large to be compared in full: when that matters, and how to read more of it. |
| `/docs/rules/ratelimit` | Why did a client get a 429? | ratelimit, 429 Node.js | ratelimit: more requests than you allow | A client went over a limit that you set: brute force, or many people behind one address, and how to tell. |
| `/docs/rules/csrf.origin` | Why was a call from another site refused? | csrf.origin, CSRF origin check | csrf.origin: a call from another site | Another site called your app with the cookies of a visitor (CSRF): how to tell, and how to allow your own sites. |
| `/docs/rules/wave.scan` | Is somebody scanning my app? | wave.scan, vulnerability scan in logs | wave.scan: one address scans your app | One address asked for many files that you do not have: what a scan means, what to check, and how to refuse it. |
| `/docs/rules/lists` | Why was this address or user refused? | ip.deny | ip.deny and the other lists you set | ip.deny, ip.restrict, user.deny and ua.deny: why a request was refused by one of your lists, and how to correct it. |
| `/docs/rules/request-values` | A value looked like an attack: what now? | sqli.request, xss.request | .request rules: a value like an attack | sqli.request, xss.request, jndi.request and the others: a value looked like an attack, and what that does and does not mean. |
| `/docs/rules/protocol` | What do the protocol rules report? | x-middleware-subrequest header | protocol rules: requests that misuse HTTP | Internal Next.js headers, method overrides, NUL characters and oversized headers: attack, or a proxy of your own. |
| `/docs/rules/probes` | Why does somebody ask for .env? | requests for .env in logs | probe rules: requests for .env, .git and more | Requests for .env, .git, wp-login.php and the like: what a scanner looks for, and what to do if a file was served. |
| `/docs/rules/known-vulnerabilities` | What does a cve rule report? | pengesa cve rules | cve rules: known vulnerabilities tried | What the cve rules of pengesa report, why the update comes first, and what each rule does not see. |
| `/cve/cve-2026-29057` | Am I affected, and how do I fix it? | CVE-2026-29057 | CVE-2026-29057: Next.js request smuggling | Next.js rewrites let a request hide another (request smuggling). Open and fixed versions, and what to do until you update. |
| `/cve/cve-2025-55182` | Am I affected, and how do I fix it? | CVE-2025-55182, React2Shell | CVE-2025-55182 (React2Shell): am I affected? | React2Shell: anybody runs code on a server with React Server Components or Next.js. Open and fixed versions, and the fix. |
| `/cve/cve-2025-29927` | Am I affected, and how do I fix it? | CVE-2025-29927, Next.js middleware bypass | CVE-2025-29927: Next.js middleware bypass | Next.js middleware can be skipped with a header, and the sign-in check in it. Open and fixed versions, and the fix. |
| `/blog` | What did you learn, and measure? | web app security blog | Blog: web app security, measured | Security of web apps, with the code, the measurements and what did not work. |
| `/features` | What can it do, and since when? | pengesa features | Features: what pengesa does, one by one | Each thing that pengesa does in a Node app, in one sentence, with the version it came in and the guide to set it up. |
| `/changelog` | What changed in this version? | pengesa changelog | Changelog: every released version | What changed in each released version of pengesa, newest first, as written in its release commit. |
| `/contributors` | Who makes this, and how do I join? | pengesa contributors | Contributors, and how to join them | The people who wrote the code, the documentation and the articles of pengesa, and how to join them. |
