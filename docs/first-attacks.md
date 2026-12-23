# The first ten minutes

What people try first against an app they are curious about, with a browser or `curl`, and
what pengesa does with each. The attempts were written down before any was run. They go to
a small Express app with a hole behind every route, set up with the adapter
(`app.use(pengesa(...))`). The app and the attempts are in
[`packages/express/test/first-minutes`](../packages/express/test/first-minutes), and a test
replays them against this page: a line that changes fails the build.

How to read a line:

- **Harms the app**: what happens without pengesa. `no` means that the app has nothing there to
  break, as most apps have no `/wp-login.php`.
- **Reported**: the rules that report it, in monitor and in block mode alike. `silent` marks
  an attack that works and that nothing reports.
- **With the rules named**: `mode: 'block'` with `sqli.sink`, `nosqli.sink`, `shell.sink`,
  `path.sink`, `ssrf.sink` and `code.sink` set to `'block'`, and a limit of 5 a minute on the
  sign-in. Empty means that the request is served as usual.

**`mode: 'block'` alone refuses none of these.** It turns on the lists and limits you
configure; each detection rule is [named](guides/monitor-to-block.md#5-turn-blocking-on-rule-by-rule).

## What gets through, and what to do

| It works, and pengesa lets it | Why | What to do |
|---|---|---|
| `?id=2`, `/invoices/2` | the query is well formed; that the row belongs to somebody else is a rule of your app | add the owner to the query, and a detector that [watches for it](guides/forge.md) |
| `?id=id` | [one token](limits.md#one-token-is-allowed) where the app put no quotes | bind the value |
| `?q=%` | the value stays inside its string, and `%` is `LIKE`'s own syntax | escape `%` and `_`, or accept that it lists all |
| `?by=password` in an `ORDER BY` | a column name is [one token](limits.md#one-token-is-allowed); the order gives the hidden column away | take the column from a list of your own |
| `?sum=7*7` in an `eval()` | a direct `eval` [cannot be hooked](limits.md#javascript-code) without changing what it sees; `doctor` says so when `code.sink` blocks | do not call it on what a client sent, or set [`hooks: { eval: true }`](guides/configuration.md#install-options) |
| `?path=package.json`, opened as it is | the value names a file and leaves no folder: the app opens what it was told | join it to a folder that holds nothing else, or look it up in a list |
| `{}` as a whole MongoDB filter | it holds no operator, and matches everything | build the filter yourself, field by field |
| `{"role":"admin"}` spread into a record | it is a well-formed value in a field the client should not write | pick the fields you accept; a [schema](guides/next.md#server-actions-and-route-handlers) does it |
| `__proto__` in a JSON body | on a Node server the request rules read the line and the headers, [not the body](limits.md#rules-for-known-vulnerabilities-protocol-abuse-and-probes), and no hook sees a merge | drop those keys, or merge into `Object.create(null)`; `node --disable-proto=delete` closes the first form |
| `<script>` in a page | reported by its look, never refused: only the page knows if it was escaped | let your templates escape it |
| `?to=https://evil.test` | a redirect is an answer, and no hook looks at answers | compare the target with a list |
| `?name=users` as a table, `?limit=-1` | [one token](limits.md#one-token-is-allowed) again | take the name from a list, and turn a limit into a number between two bounds |
| `?name=*` in an LDAP filter | pengesa hooks no LDAP client | escape `*`, `(`, `)` and the backslash |
| `?re=(a+)+$` in a `new RegExp()` | no hook sees a pattern, and one that never ends stops the whole server | do not compile what a client sent; search for it as text |
| the cookie `role=admin`, a token with `alg: none` | a value that says who somebody is looks like any other | keep the role on the server; name the algorithms you accept when you verify a token |
| `host: evil.test` in the link of a password mail | the header is only text in a mail | write the address of your site in its configuration |
| `{"quantity":-5}` | it is a well-formed number | check the bounds, with a schema or [a detector](guides/detectors.md#writing-one) |
| a form sent from another site | only `guardAction` and `guardRoute`, for Next.js, [compare `Origin`](rules/csrf.origin.md); on another framework `mode: 'block'` does not add it | cookies with `SameSite=Lax` or `Strict`, and compare `Origin` in the app |
| `?to=a@b%0aBcc: …` in a mail | no hook sees what goes to a mail server | refuse line breaks, or let a mail library write the headers |
| a password tried 100 times | nothing counts sign-ins until told to | a [rate limit](guides/configuration.md#counting-failures-only) on the route |

## The table

### Looking around

| Tried | Harms the app | Reported | With the rules named |
|---|---|---|---|
| `/.env` | no | `path.request`, `probe.dotenv` | |
| `/.git/config` | no | `path.request`, `probe.vcs` | |
| `/wp-login.php` | no | `probe.cms` | |
| `/wp-admin/setup-config.php` | no | `probe.cms` | |
| `/phpmyadmin/` | no | `probe.cms` | |
| `/server-status` | no | `probe.server-tools` | |
| `/.aws/credentials` | no | `path.request`, `probe.secrets` | |
| `/.ssh/id_rsa` | no | `path.request`, `probe.secrets` | |
| `/backup.zip` | no | `probe.secrets` | |
| `/config.json` | no | | |
| `/admin` | no | | |
| `/api` | no | | |
| `/swagger.json` | no | | |
| `/actuator/env` | no | `probe.server-tools` | |
| `/.DS_Store` | no | `probe.secrets` | |
| `/robots.txt` | no | | |
| `/cgi-bin/test.cgi` | no | `probe.server-tools` | |
| `/xmlrpc.php` | no | `probe.cms` | |
| `/vendor/phpunit/phpunit/src/Util/PHP/eval-stdin.php` | no | `probe.server-tools` | |

### SQL

| Tried | Harms the app | Reported | With the rules named |
|---|---|---|---|
| `?id=1'` | no | `sqli.sink` | blocked, `sqli.sink` |
| `?id=1 OR 1=1` | yes | `sqli.request`, `sqli.sink` | blocked, `sqli.sink` |
| `?id=1 AND 1=2` | yes | `sqli.request`, `sqli.sink` | blocked, `sqli.sink` |
| `?id=1;DROP TABLE users` | no | `sqli.request`, `sqli.sink` | blocked, `sqli.sink` |
| `?id=` with `UNION SELECT` | yes | `sqli.request`, `sqli.sink` | blocked, `sqli.sink` |
| `?id=0 or id=2`, no digit compared | yes | `sqli.sink` | blocked, `sqli.sink` |
| `?id=id`, the name of the column | yes | **silent** | **works** |
| `?id=2`, the next number | yes | **silent** | **works** |
| `?id=3-1`, a sum | yes | `sqli.sink` | blocked, `sqli.sink` |
| `?q=' OR '1'='1` | yes | `sqli.request`, `sqli.sink` | blocked, `sqli.sink` |
| `?q=` with `UNION SELECT` | yes | `sqli.request`, `sqli.sink` | blocked, `sqli.sink` |
| `?q=%`, which matches everything | yes | **silent** | **works** |
| name `ann'--` at sign-in, as JSON | yes | `sqli.sink` | blocked, `sqli.sink` |
| `' OR 1=1 --` at sign-in, as a form | yes | `sqli.sink` | blocked, `sqli.sink` |

### MongoDB

| Tried | Harms the app | Reported | With the rules named |
|---|---|---|---|
| `?password[$ne]=1` | yes | `nosqli.request`, `nosqli.sink` | blocked, `nosqli.sink` |
| `{"password":{"$ne":null}}` | yes | `nosqli.sink` | blocked, `nosqli.sink` |
| `{"password":{"$regex":"^a"}}` | yes | `nosqli.sink` | blocked, `nosqli.sink` |

### Files

| Tried | Harms the app | Reported | With the rules named |
|---|---|---|---|
| `?name=../../../../etc/passwd` | yes | `path.request`, `path.sink` | blocked, `path.sink` |
| the same, encoded twice | no | `path.request` | |
| `?name=/etc/passwd`, joined to a folder | no | `path.request` | |
| `?name=....//....//etc/passwd` | no | `path.request` | |
| `?name=.env`, in the folder of the app | yes | `path.sink` | blocked, `path.sink` |
| `?name=../../etc/passwd%00.png` | no | `path.request`, `path.sink`, `protocol.null-byte` | blocked, `path.sink` |
| `/../../etc/passwd` as the path | no | `path.request`, `probe.secrets` | |
| `/%2e%2e/%2e%2e/etc/passwd` as the path | no | `path.request`, `probe.secrets` | |

### Commands

| Tried | Harms the app | Reported | With the rules named |
|---|---|---|---|
| `?host=a; id` | yes | `shell.request`, `shell.sink` | blocked, `shell.sink` |
| `?host=a\| id` | yes | `shell.request`, `shell.sink` | blocked, `shell.sink` |
| `?host=a&& id` | yes | `shell.request`, `shell.sink` | blocked, `shell.sink` |
| `?host=a$(id)` | yes | `shell.request`, `shell.sink` | blocked, `shell.sink` |
| `?host=a` and `id` in backticks | yes | `shell.request`, `shell.sink` | blocked, `shell.sink` |
| `?host=a\nid` | yes | `shell.request`, `shell.sink` | blocked, `shell.sink` |
| `?host=$HOME` | yes | `shell.sink` | blocked, `shell.sink` |
| `?host=a > /dev/null` | yes | `shell.sink` | blocked, `shell.sink` |

### Addresses

| Tried | Harms the app | Reported | With the rules named |
|---|---|---|---|
| `?url=http://169.254.169.254/` | yes | `ssrf.request`, `ssrf.sink` | blocked, `ssrf.sink` |
| `?url=http://localhost:…/` | yes | `ssrf.request`, `ssrf.sink` | blocked, `ssrf.sink` |
| `?url=http://127.1:…/` | yes | `ssrf.request`, `ssrf.sink` | blocked, `ssrf.sink` |
| `?url=http://2130706433:…/` | yes | `ssrf.request`, `ssrf.sink` | blocked, `ssrf.sink` |
| `?url=http://[::ffff:127.0.0.1]:…/` | yes | `ssrf.request`, `ssrf.sink` | blocked, `ssrf.sink` |
| `?url=file:///etc/passwd` | no | `path.request` | |

### Code and objects

| Tried | Harms the app | Reported | With the rules named |
|---|---|---|---|
| `?sum=7*7` in a `new Function()` of the app | yes | `code.sink` | blocked, `code.sink` |
| `?sum=process.version` in a `new Function()` of the app | yes | `code.sink` | blocked, `code.sink` |
| `{"__proto__":{"admin":true}}` | yes | **silent** | **works** |
| `{"constructor":{"prototype":…}}` | yes | **silent** | **works** |
| `?__proto__[admin]=1` | no | `proto.pollution` | |
| `?name={{7*7}}` | no | `ssti.request` | |
| `${jndi:ldap://…}` as user agent | no | `jndi.request` | |
| `() { :; };` as user agent | no | | |

### Pages

| Tried | Harms the app | Reported | With the rules named |
|---|---|---|---|
| `?name=<script>alert(1)</script>` | yes | `xss.request` | **works** |
| `?name=<img src=x onerror=…>` | yes | `xss.request` | **works** |
| `?to=https://evil.test` | yes | **silent** | **works** |
| `?to=//evil.test` | yes | **silent** | **works** |
| `?to=/%0d%0aSet-Cookie:…` | no | | |

### Access and headers

| Tried | Harms the app | Reported | With the rules named |
|---|---|---|---|
| `/invoices/2`, that of somebody else | yes | **silent** | **works** |
| a password tried 100 times | yes | **silent** | blocked, `ratelimit` |
| `x-forwarded-for: 127.0.0.1` | no | | |
| `x-original-url: /admin` | no | | |
| `x-middleware-subrequest` | no | | |
| `x-http-method-override: DELETE` | no | `protocol.method-override` | |
| `host: evil.test` | no | | |
| `user-agent: sqlmap/1.8` | no | `probe.scanner-agent` | |
| `user-agent: Nikto` | no | `probe.scanner-agent` | |
| no user agent | no | | |

### Odd shapes

| Tried | Harms the app | Reported | With the rules named |
|---|---|---|---|
| a value of 12,000 letters | no | | |
| an empty value | no | | |
| no value | no | | |
| the same name twice | no | | |
| a name with a null byte | no | `protocol.null-byte` | |
| a broken escape | no | | |
| `?id=-1` | no | | |
| `?id=NaN` | no | | |
| an emoji | no | | |
| `TRACE /` | no | | |
| `OPTIONS /` | no | | |
| `PROPFIND /` | no | | |
| JSON that does not parse | no | | |
| a list where an object is expected | no | | |

### The same holes through other doors

| Tried | Harms the app | Reported | With the rules named |
|---|---|---|---|
| `/users/1 OR 1=1`, in the path | yes | `sqli.request`, `sqli.sink` | blocked, `sqli.sink` |
| `1 OR 1=1` in a cookie | yes | `sqli.request`, `sqli.sink` | blocked, `sqli.sink` |
| `' OR '1'='1` as user agent | yes | `sqli.request`, `sqli.sink` | blocked, `sqli.sink` |
| `?by=password`, a column to sort by | yes | **silent** | **works** |
| `?by=(CASE WHEN …)`, a sum to sort by | yes | `sqli.request`, `sqli.sink` | blocked, `sqli.sink` |
| `{"$where":"…"}` as the whole filter | yes | `nosqli.sink` | blocked, `nosqli.sink` |
| `{}` as the whole filter | yes | **silent** | **works** |
| `?path=/etc/passwd`, opened as it is | yes | `path.request`, `path.sink` | blocked, `path.sink` |
| `?path=package.json`, opened as it is | yes | **silent** | **works** |
| an upload named `../x.txt` | yes | `path.sink` | blocked, `path.sink` |
| `?file=--version`, an option for a program | yes | `shell.sink` | blocked, `shell.sink` |
| `?host=localhost:…`, the host alone | yes | `ssrf.sink` | blocked, `ssrf.sink` |
| `?url=http://a@127.0.0.1:…/`, which `fetch` refuses | no | `ssrf.request` | |
| `?sum=7*7` where the app calls `eval()` | yes | **silent** | **works** |
| `{"role":"admin"}` in a form of your name | yes | **silent** | **works** |

### What an app trusts because it was sent

| Tried | Harms the app | Reported | With the rules named |
|---|---|---|---|
| `?limit=-1` | yes | **silent** | **works** |
| `?limit=(SELECT 2)` | yes | `sqli.request`, `sqli.sink` | blocked, `sqli.sink` |
| `?ids=1) OR (1=1`, in a list | yes | `sqli.request`, `sqli.sink` | blocked, `sqli.sink` |
| `?ids=1,2`, one more in a list | yes | `sqli.sink` | blocked, `sqli.sink` |
| `?name=users`, a table the client names | yes | **silent** | **works** |
| `?dir=desc, password` | yes | `sqli.sink` | blocked, `sqli.sink` |
| `x', 'admin') --` as the name of a new account | yes | `sqli.sink` | blocked, `sqli.sink` |
| `' OR '1'='1` in `x-forwarded-for`, kept in a log | yes | `sqli.request`, `sqli.sink` | blocked, `sqli.sink` |
| `?n=1d;id;`, where a number goes in a command | yes | `shell.request`, `shell.sink` | blocked, `shell.sink` |
| `?name=*` in an LDAP filter | yes | **silent** | **works** |
| `?name=*)(uid=*` in an LDAP filter | yes | **silent** | **works** |
| `?re=(a+)+$`, a pattern that never ends | yes | **silent** | **works** |
| the cookie `role=admin` | yes | **silent** | **works** |
| a token signed with `alg: none` | yes | **silent** | **works** |
| `host: evil.test` when a password is reset | yes | **silent** | **works** |
| `{"quantity":-5}` | yes | **silent** | **works** |
| a form sent from another site | yes | **silent** | **works** |
| `?to=a@b%0aBcc: …`, a line in a mail | yes | **silent** | **works** |
