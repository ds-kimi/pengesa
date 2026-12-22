# Forge

Built-in rules are generic. They cannot know that an invoice belongs to one
user, or that a price must not come from the client. Forge is for the rules
that only your application has.

## See what your app exposes

```sh
npx pengesa forge map
```

It reads the code in the current folder and lists the ways in (routes, server
actions, pages, jobs) with the dangerous calls each one may reach: SQL,
MongoDB, commands, files, other servers. It runs nothing, sends nothing, and
needs no AI and no set-up: pengesa does not have to be installed in the app.

```text
    GET /api/search                               app/api/search/route.ts:3
        searchProducts > db.prepare  (text built from values)  lib/shop/queries.ts:12
```

The path reads from the route to the call. "Text built from values" means the
query or the command is put together with `${}` or `+`.

It starts with the ways in where no call has a name that speaks of the caller
(`auth()`, `requireUser()`, `canViewInvoice()`). That is a list of places to
look at, not of holes: a public search page belongs on it, and a check with
another name does not take a route off it. A name on the other side is no
proof either: the map does not know whether the check is enough.

| Option | |
|---|---|
| `--all` | every way in, not only the first to look at |
| `--json`, `--markdown` | the whole map, for a script or a pull request |
| `--no-write` | do not write `.pengesa/forge/map.json` |

It reads Next.js (App Router, server actions, `pages/api`), Express, Fastify,
Hono and Koa. It does not follow code inside packages, functions chosen at
run time, dependency injection, or callbacks given to a library at start-up,
and it ends with what it did not see in your app. How it compares with a real
parser on five applications is in
[the measurements](../benchmarks.md#does-pengesa-forge-map-see-what-is-in-the-code).

To turn what you find into a check, see [detectors of your own](detectors.md).
