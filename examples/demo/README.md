# Demo shop

> **Never deploy this app.** It is vulnerable on purpose: every route below
> hands a request value to a dangerous call. It is here to be attacked on
> your own machine.

A small Next.js 16 shop on SQLite (in memory, nothing to set up), with
pengesa installed in `instrumentation.ts`. Each route has one classic hole:

| Route | Hole | Rule that stops it |
|---|---|---|
| `/api/search?q=` | SQL injection: the text is pasted into the query | `sqli.sink` |
| `/api/export?rows=` | Command injection: the value goes into a shell line | `shell.sink` |
| `/api/download?file=` | Path traversal: `../` walks out of `invoices/` | `path.sink` |
| `/api/preview?url=` | SSRF: the server fetches any address, internal ones too | `ssrf.sink` |
| `/coupon` server action | SQL injection through an action called with a crafted code | `sqli.sink` |
| `/api/login` | No limit on password guesses | `ratelimit` |
| `/backup.sql` | A database dump left in `public/` | `probe.secrets` |

## Run it

From the root of the repository:

```sh
pnpm install
pnpm demo
```

`pnpm demo` builds pengesa, packs it, installs the tarball here with npm,
builds the shop, then runs `attack.mjs`. The script starts the shop three
times, with pengesa off (`PENGESA_MODE=off`), in monitor mode and in block
mode, sends every attack plus some normal traffic, and prints a table:

```
                                      pengesa off           pengesa monitor       pengesa block
SQL injection in search               exploited             exploited, detected   safe, detected, blocked
...
Normal traffic                        5/5 ok, 0 events      5/5 ok, 0 events      5/5 ok, 0 events
```

An attack counts as exploited only when the secret it went after is in the
answer (a password hash, a key from `config/secrets.json`, the token of a
local stand-in for an internal service, the 90% staff coupon in the cart, a
working password). Detected means pengesa logged an event under the rule in
the table above; blocked means that event stopped the request. The script
exits with 1 if any cell differs from the expected one, and CI runs it.

The last four rows are earlier attacks again, each changed in one way meant
to get past a guard: a line break where the first one used `;`, a tab inside
the address of the internal service (URL parsing drops it), the server
action called the way the page's own JavaScript calls it, and password
guesses sent under a new `X-Forwarded-For` and to `/api/login/` in turn.

Everything stays on `127.0.0.1`. The export route runs `head` through a
shell, so the demo needs macOS or Linux.

## Look around

After a run, the events are in `.pengesa/events.jsonl`:

```sh
cd examples/demo
npx pengesa dashboard      # live view on a local page
npx pengesa report         # Markdown summary
DEMO_MODE=block npm start  # the shop on http://localhost:3000, in block mode
```

## How block mode is set

The rules that guard these calls are previews, so `mode: 'block'` alone only
reports them. `lib/pengesa-config.ts` turns each one on by name in block
mode, which is what an app does once its reports look right. The rate limit
rule is stable, so block mode enforces it as it is.
