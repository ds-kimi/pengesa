# Security policy

## Reporting a vulnerability

Please report privately, not in a public issue: use **Report a
vulnerability** on the repository's Security tab (GitHub private
vulnerability reporting).

Include what you sent, what the application did with it, and the
pengesa version, framework and runtime. A failing test or a corpus case is
the best possible report.

You will get an answer within 5 working days. A fix is released as soon
as it is ready, and the advisory credits you unless you ask otherwise.

## What counts

For a security tool, getting past it is the vulnerability. All of these
are in scope:

- **A bypass.** An attack in a class pengesa claims to stop (SQL or NoSQL
  injection, command injection, path traversal, SSRF at a hooked sink; a
  rule's exploit shape at the request layer) that reaches the dangerous
  call in block mode with the rule set to block.
- **A crash or a hang caused by a request.** pengesa fails open, so an
  error is not a block; but a request that makes pengesa throw where it
  should not, slow every request down (a regular expression that
  backtracks, for example), or use memory without bound is a denial of
  service.
- **A block that is not a block.** A hook reported active that does not
  check, or a sink that runs the call and then throws.
- **A leak.** A secret from a request reaching an event, a log line, a
  report or the AI tooling unredacted; the dashboard reachable from
  another machine or a web page.
- **Anything in the published package** that reads or sends data the user
  did not configure.

Not in scope: the classes [`docs/limits.md`](docs/limits.md) lists as
out of scope or as known limits (IDOR, business logic, DDoS, code already
running in the process, a value transformed past recognition, input on an
Edge runtime reaching a sink pengesa cannot hook). A new way to hit a
documented limit is still welcome as a public issue or a corpus case.

Known bypasses are listed in [`docs/bypass-log.md`](docs/bypass-log.md)
once fixed or documented.

## Supported versions

| Version | Supported |
|---|---|
| Latest minor release | yes |
| Anything older | no: please upgrade |

pengesa follows semver. Before 1.0, a minor release may change the
config or the event schema; the changelog says how.

## Running pengesa safely

- Start in monitor mode and keep the kill switch at hand:
  `PENGESA_MODE=off` or `monitor` overrides the config at start-up.
- Set `trustProxy` to the number of proxies you run, no more.
- Keep `pengesa dashboard` on your own machine; its ingest port is not
  meant to face the internet.
