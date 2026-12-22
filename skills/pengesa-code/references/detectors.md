# Writing a detector

A detector is a small synchronous function of this app that looks at a
request, or at a dangerous call about to be made, and says what is wrong. It
only reports until `rules: { 'app.<id>': 'block' }` turns it on.

## Does the rule need one?

Fix the code first when it can be fixed. The detector is the net under the
fix. Write one when all three hold:

1. The rule is this app's own: whose row it is, who sets a value, how often.
   Injection, `../` and private addresses in a request value are what the
   built-in rules find.
2. Breaking it shows in something a detector sees (next section).
3. You can name a normal use of the same route that has to pass.

## What a detector sees

| `on` | `call` | |
|---|---|---|
| `request` | none | runs once the body has arrived and **before the app has called `setUser`**: `user` is undefined, so use it for rules about what is sent, not about who sends it |
| `sql` | `text`, `values`, `shape`, `tables`, `dialect` | `shape` is lower case, with literals and placeholders as `?` |
| `mongo` | `collection`, `method`, `filter`, `update` | not `insertOne`, `insertMany` |
| `shell` | `command`, `args`, `shell` | |
| `file` | `path`, `op` (`read`, `write`) | `path` is absolute, with `..` resolved |
| `outbound` | `host`, `port` | not the path nor the body |

Every check is also given `request` (`method`, `path`, `params`, `query`,
`headers`, `cookies`, `body`, `ip`), `user` (the text given to `setUser`, else
undefined), `tenant` and `memory`.

It does **not** see: what a query returns, what the app answers, the role of the
user, a row it would have to look up. A rule that needs one of those is a fix in
the code. Say so in the report. Often a part of it can still be seen: "nobody is
signed in", "more than 20 different ids in ten minutes", "an amount no order of
this shop reaches".

`user` works only if the app calls `setUser({ id })` where it reads the session.
Look for it. Without it, a rule about ownership cannot be checked: propose that
line, and do not write a detector that would report everybody.

A server action is served as a `POST` to the page that shows it: use
`routes: ['POST /that/page']`. Its body is a list of arguments, or form fields
whose names may start with a number (`1_amount`), so prefer `sql` and the other
calls to `request` there.

## Ready-made ones, first choice

```ts
import { neverFromClient, onlyFiles, onlyHosts, onlyQueries, ownedBy, sequence, trap } from 'pengesa';
```

| The rule | Use |
|---|---|
| A row belongs to one user | `ownedBy({ id, routes, table, column })`: `column = user` must be in the query |
| The server decides this field | `neverFromClient({ id, routes, fields })`: found at any depth of the query and body |
| Used once; or not walked through | `sequence({ id, routes, key, count, limit, window, across })`: `key` is `'params.id'`, `'body.code'` or a function; `count: 'same'` for a replay, `'different'` for ids tried in turn; `across: 'everyone'` or each client (its address) |
| The route runs these queries only | `onlyQueries({ id, routes, shapes, jobs })`: list every query of the route, those of the session too. For text built from stored values, or a column name from the client |
| The route opens these files only | `onlyFiles({ id, routes, read, write })`: absolute paths, so only when the folder is the same everywhere |
| The route calls these hosts only | `onlyHosts({ id, routes, hosts })`: name the database too |
| Nothing here has this name | `trap({ id, paths, fields })` |

`sequence` counts a request when it comes in, refused or not, and in this
process only. Choose the limit from what a real user does on a busy day, and
remember that an office shares one address.

## Your own

```ts
import { defineDetector } from 'pengesa';

export default defineDetector({
  id: 'app.transfer-amount',
  on: 'request',
  routes: ['POST /api/transfers'],
  why: 'A negative amount takes money from the receiver',
  check({ request }) {
    const { amount } = (request.body ?? {}) as { amount?: unknown };
    if (amount === undefined) return;
    const isPlain = typeof amount === 'number' || typeof amount === 'string';
    if (!isPlain || !(Number(amount) > 0)) return { reason: 'an amount that is not above zero' };
  },
});
```

- **Hostile input.** Any value may be missing, a list, an object or very long. A
  check that throws lets the call through, and `Number(x)` or `` `${x}` `` throws
  for some objects: look at `typeof` first. Then read the value the way the app
  does: if the app calls `Number(x)`, the text `"-5"` counts too.
- **Every spelling.** The same value may come in the query, a JSON body or a
  form, in another case, as a number or as text. The content type is taken care of:
  `request.body` is read as JSON and as a form, and a field that two readings do
  not agree on is a list.
- `reason` is logged as it is: no value of the request in it. Put that in `value`.
- `unsure: true` reports and never blocks. Use it when a real user could do this.
- **Second addresses.** `routes` matches the path the client asked for. When
  `rewrites` in `next.config`, a proxy or a mounted router serves the route under
  another path too, name that path as well.
- For a job, `jobs: true` and `routes: ['JOB /<name given to guardJob>']`;
  `request` is then undefined.
- Always give `routes`. A detector without them answers for no route in
  `forge check --changed`, and runs on every call.
- **Only compute.** Import `pengesa` and files next to it. No `async`, network,
  file, `process`, timer, `console`, `constructor` or code made from text:
  `forge check` rejects the file. A secret or a host name from the environment
  cannot be read; write the public name in the file.

## The files

```text
pengesa/detectors/transfer-amount.ts         export default the detector
pengesa/detectors/transfer-amount.cases.ts   export default its cases
pengesa/detectors/index.ts                   export default [transferAmount, ...]
```

The index is what the app loads, once, where pengesa starts:
`pengesa(config, { detectors })`. Without a bundler (Express, Fastify, Koa,
Hono on Node), write the ending in each import: `./transfer-amount.ts`, or
`.js` in a JavaScript app. With Next.js, leave it out.

One rule is one detector, with all the routes it holds for. Two detectors that
catch the same attacks are both `redundant`.

## The cases

```ts
import { defineCases } from 'pengesa';
import transferAmount from './transfer-amount';

const send = (body: unknown) => ({
  name: `sends ${JSON.stringify(body)}`,
  request: { method: 'POST', url: '/api/transfers', body },
});

export default defineCases(transferAmount, {
  attacks: [send({ to: 'bob', amount: -500 }), send({ to: 'bob', amount: '-500' })],
  normal: [1, 20, 99.5, '20', 100_000].map((amount) => send({ to: 'bob', amount })),
});
```

- At least 2 attacks and 5 normal cases, all different, on routes it watches.
  They are played twice, the second time in another order and by another client:
  count in `memory` only, and give `ip` when the rule depends on it.
- `call` is what the app does then: `call: { text, values, dialect }` for `sql`,
  `{ path, op }` for `file`, `{ host, port }` for `outbound`. **Copy the query
  from the code, letter by letter**, with the `dialect` of the app (`postgres`
  by default, `mysql`, `sqlite`). A case with a query the app never runs proves
  nothing.
- `user` is a text: `user: '7'`. Give it whenever the route has a signed-in user.
- Several requests in order: `{ name, steps: [{ request, after: 1000 }, ...] }`.
- Attacks are what somebody would really send, in more than one form: the plain
  one, another spelling, another route of the list, nobody signed in.
- Normal cases are the hard ones: the owner of the row, a member of staff, the
  largest order, an optional field left out, a retry after an error, the last
  use the limit allows.

```sh
npx pengesa forge check
```

`proved` keeps it. `redundant` means a built-in rule or another detector stops
every one of these attacks: delete it. `rejected` gives the reason: correct the
detector, or the case if the case is wrong. Never take a case out to get to
`proved`.
