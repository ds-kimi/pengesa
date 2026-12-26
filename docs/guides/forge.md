# Forge

Built-in rules are generic. They cannot know that an invoice belongs to one
user, or that a price must not come from the client. Forge is for the rules
that only your application has: find where they apply, write a check for each,
and keep only the checks that a test proves.

- [Follow it once](#follow-it-once) on an app of 25 lines, in about ten minutes.
- [Let your coding agent do it](skills.md) on yours, or start from a [recipe](recipes.md).
- The rest of this page is what you come back to: [the map](#see-what-your-app-exposes),
  [the proof](#prove-a-detector), [changes and CI](#be-asked-about-what-changes),
  [when one blocks a real user](#when-one-blocks-a-real-user).

## Follow it once

You need Node 22.13 or later. In an empty folder:

```sh
npm init -y
npm pkg set type=module
npm install express pengesa
```

```js
// server.js
import { DatabaseSync } from 'node:sqlite';
import express from 'express';

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE invoices (id INTEGER, owner_id TEXT, total INTEGER)');
db.exec("INSERT INTO invoices VALUES (1, 'ann', 40), (2, 'bob', 900)");

const app = express();

app.use((req, res, next) => {
  req.user = req.get('x-user'); // stands for a session
  next();
});

app.get('/api/invoices/:id', (req, res) => {
  const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id);
  res.json(invoice ?? null);
});

app.listen(3000);
```

The value is bound, so there is no SQL injection here. There is a hole all the
same: anybody reads any invoice.

### 1. Look at the map

```sh
npx pengesa forge map
```

```text
  Look here first: 1 way in with no check of the caller in sight

    GET /api/invoices/:id                         server.js:15
        db.prepare  server.js:16
```

It says where to look. You know the rule it cannot know: **an invoice is read by the
person it was sent to**.

### 2. Install pengesa, and say who is asking

`npx pengesa init` writes `pengesa.mjs`, which is loaded before the app. Then tell
pengesa who the user is, where the app finds out. In `server.js`:

```js
import { setUser } from 'pengesa/node';

app.use(async (req, res, next) => {
  req.user = req.get('x-user'); // stands for a session
  if (req.user) await setUser({ id: req.user });
  next();
});
```

### 3. Write the detector

```js
// pengesa/detectors/invoice-owner.js
import { ownedBy } from 'pengesa';

export default ownedBy({
  id: 'app.invoice-owner',
  routes: ['GET /api/invoices/:id'],
  table: 'invoices',
  column: 'owner_id',
  why: 'An invoice is read by somebody it was not sent to',
});
```

### 4. Prove it

A detector nobody tried is a guess. Its cases go next to it: what it must catch,
and what real users do that it must let pass.

```js
// pengesa/detectors/invoice-owner.cases.js
import { defineCases } from 'pengesa';
import invoiceOwner from './invoice-owner.js';

const own = (id) => ({
  name: `ann opens invoice ${id}, which is hers`,
  request: { url: `/api/invoices/${id}` },
  user: 'ann',
  call: {
    text: 'SELECT * FROM invoices WHERE id = ? AND owner_id = ?',
    values: [id, 'ann'],
    dialect: 'sqlite',
  },
});

const anyone = {
  text: 'SELECT * FROM invoices WHERE id = ?',
  values: [2],
  dialect: 'sqlite',
};

export default defineCases(invoiceOwner, {
  attacks: [
    {
      name: 'ann opens the invoice of bob',
      request: { url: '/api/invoices/2' },
      user: 'ann',
      call: anyone,
    },
    {
      name: 'nobody is signed in',
      request: { url: '/api/invoices/2' },
      call: anyone,
    },
  ],
  normal: [1, 2, 3, 4, 5].map(own),
});
```

```sh
npx pengesa forge check
```

```text
  proved     app.invoice-owner  pengesa/detectors/invoice-owner.js
             2 attacks caught, 2 that nothing else refuses; 5 normal cases let through

  1 proved; no recorded traffic to replay
```

### 5. Watch it, in monitor mode

```js
// pengesa/detectors/index.js
import invoiceOwner from './invoice-owner.js';

export default [invoiceOwner];
```

```js
// pengesa.mjs
import { install } from 'pengesa/node';
import detectors from './pengesa/detectors/index.js';

install({ mode: 'monitor' }, { detectors });
```

Start the app, and in another terminal be Ann, who opens the invoice of Bob:

```sh
node --import ./pengesa.mjs server.js
curl -H 'x-user: ann' localhost:3000/api/invoices/2
```

She gets it: monitor mode only reports. The app prints an event with
`"ruleId":"app.invoice-owner"`, `"action":"flag"` and the reason
`no filter on invoices.owner_id (node:sqlite)`.

### 6. Fix the code

The detector found a hole, and the fix is in the query:

```js
const invoice = db
  .prepare('SELECT * FROM invoices WHERE id = ? AND owner_id = ?')
  .get(req.params.id, req.user ?? null);
```

Restart. Ann gets her own invoice, `null` for the one of Bob, and no event. With
the detector set to `block` *before* this fix, she would have been refused her own
as well: the query does not say whose it is.

### 7. Turn it on

When a detector has reported no normal use for some days of real traffic:

```js
install(
  { mode: 'monitor', rules: { 'app.invoice-owner': 'block' } },
  { detectors },
);
```

A request with no `x-user` now gets a 403, and the query does not run. If somebody
takes the owner out of the query one day, everybody gets a 403 on that route in the
first test, in place of a leak that nobody sees.
[From monitor to block](monitor-to-block.md) is the same path for the built-in rules.

### 8. Be asked about the next route

```sh
npx pengesa forge map --lock
```

Commit `pengesa/`, and put `.pengesa/`, which holds working files, in `.gitignore`.
Now add a route to `server.js`:

```js
app.get('/api/stats', (req, res) => {
  res.json(db.prepare('SELECT count(*) AS invoices FROM invoices').get());
});
```

`npx pengesa forge check --changed` fails, and asks:

```text
    new      GET /api/stats                            server.js:24
             call: sql db.prepare
             no detector names it and nobody said it needs none
```

This one needs none. Say so, and the check passes:

```sh
npx pengesa forge map --none "GET /api/stats" --reason "a count, no row of anybody"
```

[In CI](#in-ci), nobody has to remember to run it.

## See what your app exposes

```sh
npx pengesa forge map
```

It reads the code in the current folder and lists the ways in (routes, server
actions, pages, jobs, [tools of a model](tools.md#find-the-tools-you-have)) with the dangerous calls each one may reach: SQL,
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
look at, not of holes: a public search page belongs on it, and so does a route whose
check has another name, until you [name it](#name-your-own-checks). A name on the other
side is no proof either: the map does not know whether the check is enough.

| Option | |
|---|---|
| `--all` | every way in, not only the first to look at |
| `--json`, `--markdown` | the whole map, for a script or a pull request |
| `--no-write` | do not write `.pengesa/forge/map.json` |
| `--lock`, `--changed`, `--none` | see [below](#be-asked-about-what-changes) |

It reads Next.js (App Router, server actions, `pages/api`), Express, Fastify,
Hono and Koa. It does not follow code inside packages, functions chosen at
run time, dependency injection, or callbacks given to a library at start-up.
Middleware given to `use()` is not a way in of its own, even when it answers a
request; the map names the ones that may reach a dangerous call. Links to folders
are not followed. It ends with what it did not see in your app. How it compares with a real
parser on five applications is in
[the measurements](../benchmarks.md#does-pengesa-forge-map-see-what-is-in-the-code).

For a script or an agent, `--units` cuts the ways in into pieces that can be
read in one go, and `--unit unit-1` prints one of them with its files.

### Name your own checks

An app has its own words: `demand(who, 'invoice.edit')`, `gate`, `signedIn()`. List
them in `pengesa/forge.json`, and commit it:

```json
{ "checks": ["demand", "gate", "access.check"] }
```

`demand` is any call of that name: a function, a method, middleware handed over by its
name, an import under another one. `access.check` is only `check` of something called
`access`, for a word too common to stand alone. The map follows your code, so a check
called three functions down counts for the route. It then says how far each name goes:

```text
  Checks named in pengesa/forge.json: demand (29 ways in), gate (4 ways in), access.check (none)
```

A name with `none` is misspelled, or the check is gone from the code.

**List only what refuses a caller.** Read the function first: does it throw, redirect or
answer 401 when the caller may not? These do not, and naming one hides the routes you are
looking for:

- a function that opens the data of an account, such as `withTenant(id, run)`: it keeps
  accounts apart, and says nothing about who asked. With an `id` from the address,
  anybody gets in;
- one that only says who is there, such as `currentVisitor()`, when the route has to
  look at the answer itself.

Run `npx pengesa forge map --lock` after a change of the list. From then on
`forge check --changed` fails when a route [loses one of them](#be-asked-about-what-changes),
or when a name is taken off the list. Until you do, it reminds you.

## Prove a detector

Each detector is one file in `pengesa/detectors/`, with its cases next to it in
`<name>.cases.ts` (or `.js`). `npx pengesa forge check` runs them. Nothing is sent
and no query is made: the detector is shown the calls the cases describe. It is
**proved** when all of this holds:

1. it catches every attack case, of which there are at least 2. When it only reports some
   of them, because its match says `unsure`, the result says how many: those are never blocked;
2. it lets every normal case through, of which at least 5 reach its check;
3. at least one attack gets through without it, with every built-in rule in
   block mode and the other detectors of the app in place;
4. its files only compute. They import files next to them and, by name, what
   `pengesa` has for detectors, and hold nothing async, no network, file, process or timer, and no code made
   from text;
5. the cases end the same when they are played again, in another order and by
   another client. A check that counts outside `memory` does not pass. A case
   that depends on an address or a browser names it.

It is **redundant** when only the third is missing: delete it. Otherwise it is
**rejected**, with the reason. The exit code is 1 when a detector in use is not
proved, so the command can run in CI. With a `pengesa/detectors/index.ts`, "in
use" means that this file imports it and does something with it; without one, every detector is,
those in folders below included. Give each
detector a file of its own: one written inside the index, or in a file the index
takes it from by name, has no cases next to it, and is rejected.

What a proof does not say: the cases are yours. A detector is as good as the
calls written in them, so copy the queries from the code or from
`pengesa routes --shapes`, not from memory. The fourth check reads the words of
the file before anything runs. It is not a sandbox: a file that means to get past
it can, and a check that never ends stops the command. Review a detector like any
other code, before you run this on a repository you do not trust.

### Read one in review

Whoever wrote it, you or an agent, a detector is a few lines that decide who is
served. Read it in this order:

1. **`why`, then the rule.** Is it true of your application? A proof says that the
   detector does what its cases say, not that the rule is right.
2. **The queries in the cases.** Are they the ones in the code? A case with a query
   the app never runs proves nothing.
3. **The normal cases.** Is there a member of staff, a retry, an empty field, the
   largest order? The one that is missing is the user you will block.
4. **`routes`.** Is the rule broken on another route that is not in the list?
5. **The code.** Could the hole be fixed there instead, or first?

### Cases

| Field | |
|---|---|
| `name` | what happens, in plain words |
| `request` | `url`, and `method`, `headers`, `body`, `ip` when they matter. A `body` that is not a text is sent as JSON |
| `job` | the name given to `guardJob` or `guardTool`, in place of `request` |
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
proved, and the request is listed: read it before you turn the detector on. When
the check fails on one, the result says so: in the app, such a call goes through.
A recorded query has no `values`, for one.

### TypeScript

The files run as they are, on Node 22.18 or later. Node 22.15 to 22.17 needs
`NODE_OPTIONS=--experimental-strip-types`. JavaScript files work on both. In
TypeScript, give a helper that makes cases the type `DetectorCase<'sql'>`, or the
kind of your detector: the [recipes](recipes.md) show it.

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
  particular. One for queries does not answer for a route that only starts a command;
  for a route that does both, it does. Server actions have no route to name either: answer for them, and
  name the detector in the reason.
- `forge map --lock` takes everything as it is, unanswered or not, and says what
  it took. Use it after a look at the whole app, not to get a check to pass.
- `--changed` follows the code, not the detectors. Run `forge check` without it
  as well, so that a detector edited on its own is proved again.

### In CI

```yaml
# .github/workflows/pengesa.yml
name: pengesa
on: [push, pull_request]
permissions:
  contents: read
jobs:
  forge:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 26
          cache: npm
      - run: npm ci
      - run: npx pengesa forge check
      - run: npx pengesa forge check --changed
```

The first command proves every detector, the second fails while a new or changed
way in has no answer. Both read the code and run nothing of your app but the files
in `pengesa/detectors/`: for a pull request from a stranger that is their code, so
give the job no secrets.

## Update or remove one

**When the code changes**, bring the cases up to date in the same commit: copy the
new query into them, add the new route to `routes`. `forge check` cannot tell that
a case describes a query the app stopped running. `--changed` lists the way in
again when its calls change, which is the moment to look.

**To remove one**, delete its two files, its line in `index`, its id in `rules` (one that
no detector has stops the app at start-up), and its mention in `pengesa/RULES.md` if there
is one. Nothing asks you about the routes
it watched until they change again: look for its `routes` first, and record a reason
with `--none` for each.

An attack case is never taken out to get a detector to pass. If the feature changed
the rule, change the rule, and say so in the commit.

## When one blocks a real user

1. **Let the user through.** Set that id to `'monitor'` in `rules` and restart. If
   you cannot deploy now, `PENGESA_MODE=monitor` and a restart stop all blocking,
   built-in rules included.
2. **Find the event.** `npx pengesa dashboard` or your log: the rule id, the route,
   the reason.
3. **Write what the user did as a normal case**, and run `npx pengesa forge check`.
   It must say `rejected`, and name the new case. If it does not, the case is not yet
   what happened: compare the query and the `user`.
4. **Correct the detector, or the code.** If the query really forgets the owner, the
   detector was right about the query, and the fix is there.
5. **Prove it again, watch it in monitor**, then turn it back on.

An `allow` entry for the route is the wrong tool: it hides the next attack too.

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
| Watched by a proved detector | a detector in use, proved, whose `routes` name it, for the request or for a kind of call it makes |
| A check of the caller is in sight | by its name, as in `forge map` |
| Answered: needs no detector | recorded with `--none`, and not changed since |
| Started by the app itself | a job: there is no caller to check |
| No detector, check or answer yet | what stays open. A public page can rightly be here |

`--out` names another folder. `--traffic` and `--config` are those of `forge check`.
