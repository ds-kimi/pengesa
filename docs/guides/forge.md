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
| `--lock`, `--changed`, `--none` | see [below](#be-asked-about-what-changes) |

It reads Next.js (App Router, server actions, `pages/api`), Express, Fastify,
Hono and Koa. It does not follow code inside packages, functions chosen at
run time, dependency injection, or callbacks given to a library at start-up,
and it ends with what it did not see in your app. How it compares with a real
parser on five applications is in
[the measurements](../benchmarks.md#does-pengesa-forge-map-see-what-is-in-the-code).

To turn what you find into a check, see [detectors of your own](detectors.md).

For a script or an agent, `--units` cuts the ways in into pieces that can be
read in one go, and `--unit unit-1` prints one of them with its files.

## Let your coding agent write them

```sh
npx pengesa skills
```

It copies five skills into the project, after showing what and asking: plain
Markdown that Claude Code, Codex, Cursor or OpenCode reads. pengesa itself calls
no model. `npx skills add ds-kimi/pengesa` installs the same files.

| Skill | |
|---|---|
| `pengesa-setup` | installs pengesa in monitor mode, and writes the rules of a new app down with you |
| `pengesa-forge` | for an app that exists: several agents read all of it, write detectors, and challenge them. It says how many agents and about how many tokens, and asks, before it starts |
| `pengesa-code` | for every change after that: does a rule apply, and does something watch it? One agent |
| `pengesa-review` | for a pull request: what it adds that nobody watches, and what it loosened |
| `pengesa-respond` | from an event in the log to an explanation, a fix and a detector |

What it found, missed and cost on three apps is in [forge results](../forge-results.md).

None of them edits the code of your app by itself or sends a request to a running
one. A detector that `forge check` does not prove is not kept, whoever wrote it.
They leave `pengesa/` in your repository: `RULES.md`, the rules of your app in
plain words that you confirmed, `detectors/`, `map.lock.json`, and after a
forge a `REPORT.md` that lists the holes to fix. Do not publish that last one
before they are.

`npx pengesa skills --instructions` adds a block of a few lines to `AGENTS.md` or
`CLAUDE.md`, so that an agent reads the rules before it changes a route. The rest
of the file is not touched. `npx pengesa skills --remove` takes out the block and
the skills.

## Prove a detector

A detector nobody tried is a guess. Put each one in `pengesa/detectors/`, with
its cases next to it:

```text
pengesa/detectors/invoice-owner.ts
pengesa/detectors/invoice-owner.cases.ts
```

```ts
// invoice-owner.ts
import { ownedBy } from 'pengesa';

export default ownedBy({
  id: 'app.invoice-owner',
  routes: ['GET /api/invoices/:id'],
  table: 'invoices',
  column: 'owner_id',
});
```

```ts
// invoice-owner.cases.ts
import { type DetectorCase, defineCases } from 'pengesa';
import invoiceOwner from './invoice-owner';

const own = (id: number): DetectorCase<'sql'> => ({
  name: `ann opens invoice ${id}, which is hers`,
  request: { url: `/api/invoices/${id}` },
  user: 'ann',
  call: { text: 'SELECT * FROM invoices WHERE id = $1 AND owner_id = $2', values: [id, 'ann'] },
});

export default defineCases(invoiceOwner, {
  attacks: [
    {
      name: 'ann opens the invoice of bob',
      request: { url: '/api/invoices/2' },
      user: 'ann',
      call: { text: 'SELECT * FROM invoices WHERE id = $1', values: [2] },
    },
    {
      name: 'nobody is signed in',
      request: { url: '/api/invoices/2' },
      call: { text: 'SELECT * FROM invoices WHERE id = $1', values: [2] },
    },
  ],
  normal: [1, 2, 3, 4, 5].map(own),
});
```

```sh
npx pengesa forge check
```

```text
  proved     app.invoice-owner  pengesa/detectors/invoice-owner.ts
             2 attacks caught, 2 that nothing else refuses; 5 normal cases let through

  1 proved; no recorded traffic to replay
```

Nothing is sent and no query is made: the detector is shown the calls the
cases describe. It is **proved** when all of this holds:

1. it catches every attack case, of which there are at least 2;
2. it lets every normal case through, of which at least 5 reach its check;
3. at least one attack gets through without it, with every built-in rule in
   block mode and the other detectors of the app in place;
4. its files only compute. They import `pengesa` and files next to them, and
   hold nothing async, no network, file, process or timer, and no code made
   from text.

It is **redundant** when only the third is missing: delete it. Otherwise it is
**rejected**, with the reason. The exit code is 1 when a detector in use is not
proved, so the command can run in CI. With a `pengesa/detectors/index.ts`, "in
use" means that this file imports it; without one, every detector is.

What a proof does not say: the cases are yours. A detector is as good as the
calls written in them, so copy the queries from the code or from
`pengesa routes --shapes`, not from memory. The fourth check reads the words of
the file before anything runs. It is not a sandbox: review a detector like any
other code.

### Cases

| Field | |
|---|---|
| `name` | what happens, in plain words |
| `request` | `url`, and `method`, `headers`, `body`, `ip` when they matter. A `body` that is not a text is sent as JSON |
| `job` | the name given to `guardJob`, in place of `request` |
| `user`, `tenant` | the ids given to `setUser` and `setTenant` |
| `call` | what the detector looks at: `{ text, values, dialect }` for `sql` (`dialect` is `'postgres'`, `'mysql'` or `'sqlite'`; `postgres` when left out), `{ collection, method, filter, update }` for `mongo`, `{ command, args }` for `shell`, `{ path, op }` for `file`, `{ host, port }` for `outbound`. None for `request` |
| `steps` | several of the above in order, for a detector that counts. `after` is the time since the step before, in milliseconds |

Write a `path` the way the code builds it, with its `..`. A shell call with
`args` is a program started without a shell.

### Put it in use

List the detectors in one file, and load it where pengesa starts:

```ts
// pengesa/detectors/index.ts
import invoiceOwner from './invoice-owner';

export default [invoiceOwner];
```

```ts
// instrumentation.ts, in Next.js
import { register as pengesa } from 'pengesa/next';
import detectors from './pengesa/detectors';

export function register() {
  pengesa({ mode: 'monitor' }, { detectors });
}
```

Elsewhere the config is in `pengesa.mjs`, or in the call to the adapter:
`install({ mode: 'monitor' }, { detectors })`. Node runs these files itself, with
no bundler, so it needs two things that `forge check` does not:

- the full name of every file, in the index too: `./pengesa/detectors/index.js`,
  `./invoice-owner.js`;
- files it takes for modules. When `package.json` says `"type": "commonjs"`,
  which `npm init` writes, name them `.mjs` (or `.mts`): `index.mjs`,
  `invoice-owner.mjs`, `invoice-owner.cases.mjs`.

An ownership rule needs to know who asks: call
[`setUser`](configuration.md#naming-the-user) where the session is read. The
detector then reports. Turn it on with
`rules: { 'app.invoice-owner': 'block' }` when it has reported no normal use.

### Recorded traffic

Put recorded requests in `.pengesa/forge/traffic/`, or name them with
`--traffic`. The files are those of `pengesa replay`, and a request can also
have a `user` and a `tenant`. A detector that would report one of them stays
proved, and the request is listed: read it before you turn the detector on.

### TypeScript

The files run as they are, on Node 22.18 or later. Node 22.15 to 22.17 needs
`NODE_OPTIONS=--experimental-strip-types`. JavaScript files work on both.

## Share what you did

```sh
npx pengesa forge report
```

It writes `.pengesa/forge/report.html` and `report.md`: how many ways in there
are and what they may reach, how many a proved detector watches, the detectors
with their proof, and what stays open. The page is one file. It loads nothing,
runs no script, and reads well in light, in dark and on paper.

It is made to be posted, so it holds counts and the names of your detectors, and
no route, file, query, reason or value from a case. The name of the app is on
it: `--name` puts another one. Read it once before you share it.

`--details` is for your team. It names the ways in that nobody watches, with
their code, which is a list for an attacker: do not publish that one.

| In the page | |
|---|---|
| Watched by a proved detector | a detector in use, proved, whose `routes` name it |
| A check of the caller is in sight | by its name, as in `forge map` |
| Answered: needs no detector | recorded with `--none`, and not changed since |
| Started by the app itself | a job: there is no caller to check |
| No detector, check or answer yet | what stays open. A public page can rightly be here |

`--out` names another folder. `--traffic` and `--config` are those of `forge check`.

## Be asked about what changes

A new route is where a new hole is. Record the app as it is now, and commit the
file:

```sh
npx pengesa forge map --lock      # writes pengesa/map.lock.json
```

From then on, in CI or in a git hook:

```sh
npx pengesa forge check --changed
```

It lists the ways in that are new, that make a call they did not make, that
give a call something else, or that lost a check of the caller. It proves the
detectors whose `routes` name them, and fails while one of them has neither a
detector nor an answer. **Most need no detector.** Say so, with the reason:

```sh
npx pengesa forge map --none "GET /api/search" --reason "public, bound values only"
```

The reason is kept in `pengesa/map.lock.json` and holds until that way in
changes again. `forge map --changed` gives the same list without failing.

- The file holds names and digests: no source, no query, no line number.
  Moving code, renaming a file, comments and layout change nothing. A
  formatter that adds or removes brackets around a value can.
- Calls that a quarter of the app goes through, such as the query behind the
  session, are kept once, as `shared code`, and asked about once.
- A detector without `routes` watches everywhere, so it answers for no route in
  particular. Server actions have no route to name either: answer for them, and
  name the detector in the reason.
- `forge map --lock` takes everything as it is, unanswered or not, and says what
  it took. Use it after a look at the whole app, not to get a check to pass.
- `--changed` follows the code, not the detectors. Run `forge check` without it
  as well, so that a detector edited on its own is proved again.
