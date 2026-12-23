# Rules

Every rule id pengesa can report. An id is permanent: it is never renamed or used
again, so an `allow` entry or a `rules` setting keeps its meaning.

**Level.** `stable` rules block in `mode: 'block'`. `preview` rules report, and block
only when you name them: `rules: { 'sqli.sink': 'block' }`. The reasons are in
[design, D15](../design.md). What each one misses is in [limits](../limits.md).

Ids that start with `app.` are the [detectors](../guides/detectors.md) of your
application. No built-in rule uses that prefix.

## At the dangerous call (Node)

Each looks at a call about to be made, and reports it when a value of the request
changes what the call does.

| Id | Level | The call |
|---|---|---|
| `sqli.sink` | preview | a SQL query |
| `nosqli.sink` | preview | a filter of MongoDB or Prisma |
| `shell.sink` | preview | a command (`child_process`) |
| `path.sink` | preview | a file path (`fs`) |
| `ssrf.sink` | preview | a connection to an address that is not public |
| `code.sink` | preview | text compiled by `Function`, `vm`, or `eval` when [hooked](../guides/configuration.md#install-options) |
| `tenant.sink` | preview | a query without the tenant of the request. Needs [`tenant`](../guides/configuration.md#tenant-isolation) |
| `outbound.deny` | stable | a connection to a host missing from [`outbound.allow`](../guides/configuration.md#outbound-allow-list) |
| `shell.deny` | preview | a program missing from [`commands.allow`](../guides/configuration.md#programs-the-app-may-start) |
| `input.untracked` | preview | any call, for a request with more input than is kept: the rest was not compared |

## Lists and limits you set

They do nothing until they are [configured](../guides/configuration.md#the-config).

| Id | Level | It refuses |
|---|---|---|
| `ip.deny` | stable | an address in `deny.ips` |
| `ip.restrict` | stable | an address outside the list of a `restrict` path |
| `user.deny` | stable | a user in `deny.users` |
| `ua.deny` | stable | a user agent in `deny.userAgents` |
| `ratelimit` | stable | a request over a `rateLimits` entry, with a 429 |
| `csrf.origin` | stable | a call from another site, in `guardAction` and `guardRoute` |
| `wave.scan` | preview | an address that asked for many probe paths. Reports without being configured; refuses with [`waves.block`](../guides/events-and-dashboard.md#attack-waves) |

## On the request

They look at what the client sent, before the app runs. A `.request` rule says what a
value looks like, not that it did anything: leave these in monitor. They are not loaded
by [`install` alone](../guides/express.md#or-with-a-preload-file). On a Node server they
read the address and the headers; values in a body are read on Edge and in front of a
Fetch server only ([limits](../limits.md#rules-for-known-vulnerabilities-protocol-abuse-and-probes)).

| Id | Level | What it sees |
|---|---|---|
| `sqli.request` | preview | a value that looks like SQL injection |
| `nosqli.request` | preview | a field that carries a MongoDB operator |
| `shell.request` | preview | a value that looks like a shell command |
| `code.request` | preview | a value that looks like JavaScript code injection |
| `path.request` | preview | a value that looks like path traversal |
| `ssrf.request` | preview | a URL to a host inside the network |
| `xss.request` | preview | a value that looks like cross-site scripting |
| `ssti.request` | preview | a template expression |
| `jndi.request` | preview | a JNDI lookup (Log4Shell probe) |
| `proto.pollution` | preview | a field name that reaches `Object.prototype` |
| `cve.2025-55182` | preview | a React Server Function reply built to run code. Next.js only, in `withPengesa` on Edge: it reads the body. Upgrade |
| `cve.2025-29927` | preview | a request that tells Next.js to skip its middleware. Next.js only |
| `cve.2026-29057` | preview | a chunked `DELETE` or `OPTIONS`, the shape of rewrite smuggling. Next.js only |
| `protocol.internal-header` | preview | a header internal to Next.js, from the network. Next.js only |
| `protocol.method-override` | preview | a method override where none is legitimate |
| `protocol.null-byte` | preview | a NUL character in the path or a value |
| `protocol.oversized-header` | preview | a header, or a number of headers, no client sends |
| `probe.dotenv` | preview | a request for an environment file |
| `probe.vcs` | preview | for version control metadata, such as `/.git/config` |
| `probe.secrets` | preview | for a credential, key, dump or editor file |
| `probe.cms` | preview | for the login or setup of a PHP content system |
| `probe.server-tools` | preview | for the admin, debug or shell endpoint of other software |
| `probe.scanner-agent` | preview | the default user agent of an attack tool |

A `cve.` rule is left out when the installed version of Next.js or React has the fix.
