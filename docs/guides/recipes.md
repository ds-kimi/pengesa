# Recipes

One complete detector for each of ten needs, with the cases that prove it. Copy
the two files into `pengesa/detectors/`, change the routes, tables and queries to
yours, and run `npx pengesa forge check`. A test of this repository runs every
one of them as written here.

**Fix the code first.** Each recipe starts with the fix. The detector is the net
under it: it reports when the fix is forgotten in the next route, or lost in a
rewrite. While the code is not fixed, a detector set to `block` can refuse normal
use as well as the attack. Each one starts by reporting only
([put it in use](forge.md#put-it-in-use)).

| Need | Built with |
|---|---|
| [A record of somebody else](#a-record-of-somebody-else) | `ownedBy` |
| [A price sent by the client](#a-price-sent-by-the-client) | `neverFromClient` |
| [A role chosen at sign-up](#a-role-chosen-at-sign-up) | `neverFromClient` |
| [A coupon used twice](#a-coupon-used-twice) | `sequence` |
| [Ids tried in turn](#ids-tried-in-turn) | `sequence` |
| [A refund above the order](#a-refund-above-the-order) | `defineDetector` on `sql` |
| [One tenant reading another](#one-tenant-reading-another) | the `tenant` setting, and `defineDetector` on `sql` |
| [A stored value in the query of a job](#a-stored-value-in-the-query-of-a-job) | `onlyQueries` |
| [A webhook sent inside your network](#a-webhook-sent-inside-your-network) | `defineDetector` on `outbound` |
| [Somebody guessing names](#somebody-guessing-names) | `trap` |

The examples use Postgres. For MySQL or SQLite, name the `dialect` in each `call`
that has a query. `ownedBy` and `onlyQueries` read SQL and never see a call to MongoDB:
there, look at the filter, as [the first recipe](#the-same-with-mongodb) does. What each
builder does is in [detectors](detectors.md).

## A record of somebody else

Ann opens `/api/bookings/2`, which belongs to Bob.

**In the code:** put the owner in the query, `WHERE id = $1 AND member_id = $2`,
with the id from the session.

```ts
// pengesa/detectors/booking-owner.ts
import { ownedBy } from 'pengesa';

export default ownedBy({
  id: 'app.booking-owner',
  routes: ['/api/bookings/:id'],
  table: 'bookings',
  column: 'member_id',
  why: 'A booking is read or changed by somebody who did not make it',
});
```

```ts
// pengesa/detectors/booking-owner.cases.ts
import { type DetectorCase, defineCases } from 'pengesa';
import bookingOwner from './booking-owner';

const read = 'SELECT * FROM bookings WHERE id = $1';
const cancel = 'UPDATE bookings SET cancelled = true WHERE id = $1';

const own = (id: number, method: string, text: string): DetectorCase<'sql'> => ({
  name: `ann sends ${method} for booking ${id}, which is hers`,
  request: { method, url: `/api/bookings/${id}` },
  user: 'ann',
  call: { text: `${text} AND member_id = $2`, values: [id, 'ann'] },
});

export default defineCases(bookingOwner, {
  attacks: [
    {
      name: 'ann opens the booking of bob',
      request: { url: '/api/bookings/2' },
      user: 'ann',
      call: { text: read, values: [2] },
    },
    {
      name: 'ann cancels the booking of bob',
      request: { method: 'DELETE', url: '/api/bookings/2' },
      user: 'ann',
      call: { text: cancel, values: [2] },
    },
    {
      name: 'nobody is signed in',
      request: { url: '/api/bookings/2' },
      call: { text: read, values: [2] },
    },
  ],
  normal: [
    own(1, 'GET', read),
    own(3, 'GET', read),
    own(4, 'GET', read),
    own(1, 'DELETE', cancel),
    own(3, 'DELETE', cancel),
  ],
});
```

**It misses** a check made after the query (`if (booking.memberId !== user.id)`): the
row is not shown to detectors, so a correct route written that way is reported, or
refused when the rule is on `block`. So is `booking.save()` of an ORM: it reads the row
with its owner, then writes `WHERE id = $1` alone. Use an update that names the owner
(`update({ id, memberId }, ...)`). A query with a top-level `OR`, a subquery or a CTE is
reported and never blocked, since it cannot be read for sure. Needs
[`setUser`](configuration.md#naming-the-user). Leave out of `routes` the ones where
staff open every booking.

### The same with MongoDB

`ownedBy` does not see these calls. This one looks for the owner in the filter:

```ts
// pengesa/detectors/booking-filter.ts
import { defineDetector } from 'pengesa';

export default defineDetector({
  id: 'app.booking-filter',
  on: 'mongo',
  routes: ['/api/bookings/:id'],
  why: 'A booking is read or changed by somebody who did not make it',
  check({ call, user }) {
    if (call.collection !== 'bookings') return;
    if (Array.isArray(call.filter)) return { reason: 'a pipeline, not read here', unsure: true };
    const { memberId } = (call.filter ?? {}) as { memberId?: unknown };
    // An `ObjectId` prints its id. An operator such as `{ $ne: null }` prints something else.
    if (user === undefined || String(memberId) !== user)
      return { reason: 'the filter does not hold the member who asks' };
  },
});
```

```ts
// pengesa/detectors/booking-filter.cases.ts
import { type DetectorCase, defineCases } from 'pengesa';
import bookingFilter from './booking-filter';

const ask = (name: string, method: string, filter: unknown): DetectorCase<'mongo'> => ({
  name,
  request: { url: '/api/bookings/2' },
  user: 'ann',
  call: { collection: 'bookings', method, filter },
});

export default defineCases(bookingFilter, {
  attacks: [
    ask('ann opens the booking of bob', 'findOne', { _id: 2 }),
    ask('ann cancels the booking of bob', 'updateOne', { _id: 2 }),
    ask('any member will do', 'findOne', { _id: 2, memberId: { $ne: null } }),
  ],
  normal: [
    ask('ann opens hers', 'findOne', { _id: 1, memberId: 'ann' }),
    ask('ann lists hers', 'find', { memberId: 'ann' }),
    ask('ann cancels hers', 'updateOne', { _id: 1, memberId: 'ann' }),
    ask('ann deletes hers', 'deleteOne', { _id: 1, memberId: 'ann' }),
    ask('ann looks for the open ones', 'find', { memberId: 'ann', cancelled: { $ne: true } }),
  ],
});
```

**It misses** an insert, which detectors are not shown, and only reports a pipeline or a
`bulkWrite`. A filter that holds the owner inside `$and` is refused: write it at the
top. `booking.save()` of Mongoose is refused too, since it looks for the `_id` alone:
use `updateOne` with the owner.

## A price sent by the client

The browser sends `{ "sku": "lamp", "price": 0.01 }` and the server believes it.

**In the code:** read the price from the database, and take named fields from the
body (`const { sku, quantity } = body`), never a spread of it.

```ts
// pengesa/detectors/order-price.ts
import { neverFromClient } from 'pengesa';

export default neverFromClient({
  id: 'app.order-price',
  routes: ['POST /api/orders'],
  fields: ['price', 'unitPrice', 'total', 'discount'],
  why: 'The server computes what an order costs',
});
```

```ts
// pengesa/detectors/order-price.cases.ts
import { defineCases } from 'pengesa';
import orderPrice from './order-price';

const order = (name: string, body: unknown, query = '') => ({
  name,
  request: { method: 'POST', url: `/api/orders${query}`, body },
});

export default defineCases(orderPrice, {
  attacks: [
    order('a price next to the product', { sku: 'lamp', quantity: 1, price: 0.01 }),
    order('a price inside a line', { lines: [{ sku: 'lamp', quantity: 1, unitPrice: 0 }] }),
    order('a total in the query', { sku: 'lamp', quantity: 1 }, '?total=1'),
  ],
  normal: [
    order('one lamp', { sku: 'lamp', quantity: 1 }),
    order('a hundred lamps', { sku: 'lamp', quantity: 100 }),
    order('two lines', { lines: [{ sku: 'lamp', quantity: 1 }, { sku: 'desk', quantity: 2 }] }),
    order('a note that speaks of the price', { sku: 'lamp', quantity: 1, note: 'price is fine' }),
    order('a gift', { sku: 'lamp', quantity: 1, gift: true, message: 'total surprise' }),
  ],
});
```

**It misses** a negative or absurd `quantity`, and a price under a name that is not
in the list. A form of your own that sends the price for display is reported: stop
sending it.

## A role chosen at sign-up

`POST /api/signup` with `role=admin` in it, and a server that saves the whole body.

**In the code:** save named fields only, and set the role on the server.

```ts
// pengesa/detectors/signup-role.ts
import { neverFromClient } from 'pengesa';

export default neverFromClient({
  id: 'app.signup-role',
  routes: ['POST /api/signup', 'PATCH /api/profile'],
  fields: ['role', 'isAdmin', 'is_admin', 'permissions', 'verified'],
  why: 'Nobody gives a role to themselves',
});
```

```ts
// pengesa/detectors/signup-role.cases.ts
import { defineCases } from 'pengesa';
import signupRole from './signup-role';

const signup = (name: string, body: unknown) => ({
  name,
  request: { method: 'POST', url: '/api/signup', body },
});

const profile = (name: string, body: unknown) => ({
  name,
  request: { method: 'PATCH', url: '/api/profile', body },
});

export default defineCases(signupRole, {
  attacks: [
    signup('a role at sign-up', { email: 'eve@example.com', role: 'admin' }),
    profile('a flag inside an object', { profile: { name: 'eve', isAdmin: true } }),
    {
      name: 'a role in a form',
      request: {
        method: 'POST',
        url: '/api/signup',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'email=eve%40example.com&user[role]=admin',
      },
    },
  ],
  normal: [
    signup('an account', { email: 'ann@example.com', password: 'correct horse' }),
    signup('an account with a name', { email: 'bob@example.com', name: 'Bob', news: false }),
    signup('a job title', { email: 'cid@example.com', title: 'Head of roles' }),
    profile('a new name', { name: 'Ann B.' }),
    profile('a new language', { settings: { language: 'fr' } }),
  ],
});
```

**It misses** the column you did not think of: compare the list with the columns of
the table. The page where an administrator changes roles is another route; keep it
out of `routes`.

## A coupon used twice

A personal code is sent with two orders, at the same second or a day apart.

**In the code:** a unique constraint on the use of the code, in the transaction
that makes the order. Nothing else holds against two requests at once.

```ts
// pengesa/detectors/coupon-once.ts
import { sequence } from 'pengesa';

export default sequence({
  id: 'app.coupon-once',
  routes: ['POST /api/checkout'],
  // Read the way the application reads it: "Save10 " is SAVE10 there.
  key({ body }) {
    const { coupon } = (body ?? {}) as { coupon?: unknown };
    return typeof coupon === 'string' ? coupon.trim().toUpperCase() : undefined;
  },
  count: 'same',
  across: 'everyone',
  limit: 1,
  window: '24h',
  why: 'A coupon pays for one order',
});
```

```ts
// pengesa/detectors/coupon-once.cases.ts
import { defineCases } from 'pengesa';
import couponOnce from './coupon-once';

const pay = (body: unknown, ip = '203.0.113.7') => ({
  request: { method: 'POST', url: '/api/checkout', body, ip },
});
const DAY = 24 * 60 * 60 * 1000;

export default defineCases(couponOnce, {
  attacks: [
    {
      name: 'the same coupon twice',
      steps: [pay({ cart: 1, coupon: 'ANN-7F3K' }), pay({ cart: 2, coupon: 'ANN-7F3K' })],
    },
    {
      name: 'by two people, written another way',
      steps: [
        pay({ cart: 1, coupon: 'ANN-7F3K' }),
        pay({ cart: 3, coupon: ' ann-7f3k' }, '198.51.100.4'),
      ],
    },
  ],
  normal: [
    { name: 'one coupon', ...pay({ cart: 1, coupon: 'ANN-7F3K' }) },
    { name: 'no coupon', ...pay({ cart: 1 }) },
    { name: 'two orders without one', steps: [pay({ cart: 1 }), pay({ cart: 2 })] },
    {
      name: 'two coupons',
      steps: [pay({ cart: 1, coupon: 'ANN-7F3K' }), pay({ cart: 2, coupon: 'ANN-9Q2M' })],
    },
    {
      name: 'an empty field, twice',
      steps: [pay({ cart: 1, coupon: null }), pay({ cart: 2, coupon: null })],
    },
    {
      name: 'a code that is given again two days later',
      steps: [pay({ cart: 1, coupon: 'MONDAY' }), { ...pay({ cart: 2, coupon: 'MONDAY' }), after: 2 * DAY }],
    },
  ],
});
```

**It misses** the second use after a restart, after the window, or on another
instance: counts live in one process. A request is counted when it comes in, so a
payment that failed and is sent again is reported. If that happens in your shop,
raise `limit` before you block.

## Ids tried in turn

One client asks for `/api/invoices/1`, `/2`, `/3` and so on.

**In the code:** the owner in the query, as in
[the first recipe](#a-record-of-somebody-else). Ids that cannot be guessed help, and
do not replace it.

```ts
// pengesa/detectors/invoice-walk.ts
import { sequence } from 'pengesa';

export default sequence({
  id: 'app.invoice-walk',
  routes: ['GET /api/invoices/:id'],
  key: 'params.id',
  limit: 30,
  window: '10m',
  why: 'One client goes through the invoices one by one',
});
```

```ts
// pengesa/detectors/invoice-walk.cases.ts
import { defineCases } from 'pengesa';
import invoiceWalk from './invoice-walk';

const open = (id: number | string, after = 1000) => ({
  request: { url: `/api/invoices/${id}` },
  after,
});
const range = (length: number) => Array.from({ length }, (_, i) => i + 1);

export default defineCases(invoiceWalk, {
  attacks: [
    { name: '31 invoices in half a minute', steps: range(31).map((id) => open(id)) },
    { name: 'the same, backwards', steps: range(31).map((id) => open(9000 - id, 50)) },
  ],
  normal: [
    { name: 'one invoice', ...open(1) },
    { name: 'the 30 of a busy year', steps: range(30).map((id) => open(id)) },
    { name: 'one invoice, reloaded all day', steps: range(60).map(() => open(7)) },
    { name: 'one every minute, all morning', steps: range(120).map((id) => open(id, 60_000)) },
    { name: 'two, compared for a while', steps: range(50).map((i) => open(1 + (i % 2))) },
  ],
});
```

**It misses** the first 30, anybody patient, and anybody with many addresses. People
behind one address share a count: choose `limit` for the busiest office you serve,
and set [`trustProxy`](configuration.md#the-client-address).

## A refund above the order

`POST /api/orders/7/refund` with an amount larger than what was paid.

**In the code:** let the query that writes the refund hold the limit, so that two
requests at once cannot pass it together, and look at how many rows it changed:

```sql
UPDATE orders SET refunded = refunded + $1
WHERE id = $2 AND $1 > 0 AND refunded + $1 <= total
```

A detector cannot compare the amount with the total: they never meet in one call.
It can see that the condition is still in the query.

```ts
// pengesa/detectors/refund-limit.ts
import { defineDetector } from 'pengesa';

export default defineDetector({
  id: 'app.refund-limit',
  on: 'sql',
  why: 'A refund is written without comparing it with what was paid',
  routes: ['POST /api/orders/:id/refund'],
  check({ call }) {
    if (!call.tables.includes('orders')) return;
    if (call.shape === undefined) return { reason: 'a query that cannot be read', unsure: true };
    // Many ORMs write "orders"."refunded", or `orders`.`refunded` in MySQL.
    const shape = call.shape.replace(/["`]/g, '');
    if (!shape.startsWith('update')) return;
    if (!/\bwhere\b.*\brefunded \+ \? <= (?:orders\.)?total\b/.test(shape))
      return { reason: 'a refund that is not held to the total of the order' };
  },
});
```

```ts
// pengesa/detectors/refund-limit.cases.ts
import { type DetectorCase, defineCases } from 'pengesa';
import refundLimit from './refund-limit';

const write = 'UPDATE orders SET refunded = refunded + $1';
const held = `${write} WHERE id = $2 AND $1 > 0 AND refunded + $1 <= total`;

const refund = (name: string, amount: number, text: string): DetectorCase<'sql'> => ({
  name,
  request: { method: 'POST', url: '/api/orders/7/refund', body: { amount } },
  user: 'ann',
  call: { text, values: [amount, 7] },
});

export default defineCases(refundLimit, {
  attacks: [
    refund('900 back on an order of 50', 900, `${write} WHERE id = $2`),
    refund('a check on the state only', 900, `${write} WHERE id = $2 AND paid = true`),
  ],
  normal: [
    refund('a part of the order', 10, held),
    refund('all of it', 50, held),
    refund('some cents', 0.5, held),
    refund('too much, which the query turns down', 900, held),
    refund('names in quotes', 10, held.replace(/\b(orders|refunded|total)\b/g, '"$1"')),
    refund('the order is read first', 10, 'SELECT * FROM orders WHERE refunded < $1 AND id = $2'),
  ],
});
```

**It misses** an `OR` that makes the condition useless, a second route that pays
money back, and a payment service that is called whatever the query answered.

## One tenant reading another

A user of one company opens the projects of another.

**In the code:** the tenant in every query, or row level security in the database.

**In the config, before any detector:** the built-in
[tenant isolation](configuration.md#tenant-isolation) checks that every query of a
request with a tenant holds that tenant: with `column` in its `WHERE`, or with
`setting` on its connection, when row level security does the filtering. A detector
for the same thing is `redundant`.

It does not look at a request where `setTenant` was never called. That is the new
route where somebody forgot it, and this detector finds it:

```ts
// pengesa/detectors/tenant-named.ts
import { defineDetector } from 'pengesa';

const OF_A_TENANT = ['projects', 'invoices', 'members'];

export default defineDetector({
  id: 'app.tenant-named',
  on: 'sql',
  routes: ['/api/projects/**', '/api/invoices/**'],
  why: 'Rows of a company are read before anybody said which company',
  check({ call, tenant }) {
    if (tenant !== undefined) return;
    const table = OF_A_TENANT.find((name) => call.tables.includes(name));
    if (table) return { reason: `${table} is used and no tenant is set` };
  },
});
```

```ts
// pengesa/detectors/tenant-named.cases.ts
import { type DetectorCase, defineCases } from 'pengesa';
import tenantNamed from './tenant-named';

const inside = (name: string, url: string, text: string): DetectorCase<'sql'> => ({
  name,
  request: { url },
  user: 'ann',
  tenant: 'acme',
  call: { text, values: ['acme'] },
});

export default defineCases(tenantNamed, {
  attacks: [
    {
      name: 'a new route forgot the tenant',
      request: { url: '/api/projects/export' },
      user: 'ann',
      call: { text: 'SELECT * FROM projects' },
    },
    {
      name: 'an invoice by its id alone',
      request: { url: '/api/invoices/2' },
      user: 'ann',
      call: { text: 'SELECT * FROM invoices WHERE id = $1', values: [2] },
    },
  ],
  normal: [
    inside('the list', '/api/projects', 'SELECT * FROM projects WHERE tenant_id = $1'),
    inside('the invoices', '/api/invoices', 'SELECT * FROM invoices WHERE tenant_id = $1'),
    inside('the count', '/api/projects/count', 'SELECT count(*) FROM projects WHERE tenant_id = $1'),
    inside('the team', '/api/projects/team', 'SELECT * FROM members WHERE tenant_id = $1'),
    {
      name: 'the session is read before the tenant is known',
      request: { url: '/api/projects' },
      call: { text: 'SELECT user_id FROM sessions WHERE token = $1', values: ['t'] },
    },
  ],
});
```

**It misses** a tenant taken from the request instead of the session, and a table
that is not in the list. The two together, the setting and the detector, need
`setTenant` to be called with an id the server chose.

## A stored value in the query of a job

Somebody signs up as `x' OR '1'='1`. Nothing happens, until the nightly job puts
that name into a query.

**In the code:** bind the value (`WHERE name = $1`), in jobs as well.

The built-in rule looks for values of the current request, and a job has none.
[`untrusted()`](monitor-to-block.md#1-check-the-hooks-fired) marks a stored value.
This detector needs no mark: the job runs these queries and no other.

```ts
// pengesa/detectors/digest-queries.ts
import { onlyQueries } from 'pengesa';

export default onlyQueries({
  id: 'app.digest-queries',
  routes: ['JOB /digest'],
  jobs: true,
  shapes: [
    'SELECT id, name FROM users WHERE digest = true',
    "SELECT title FROM posts WHERE author = 'ann' ORDER BY created_at DESC LIMIT 10",
  ],
  why: 'The digest reads two things, whatever the names in it say',
});
```

```ts
// pengesa/detectors/digest-queries.cases.ts
import { type DetectorCase, defineCases } from 'pengesa';
import digestQueries from './digest-queries';

const posts = (author: string): DetectorCase<'sql'> => ({
  name: `the posts of ${author}`,
  job: 'digest',
  call: {
    text: `SELECT title FROM posts WHERE author = '${author}' ORDER BY created_at DESC LIMIT 10`,
  },
});

export default defineCases(digestQueries, {
  attacks: [posts("x' OR '1'='1"), posts("x' UNION SELECT password FROM users --")],
  normal: [
    posts('ann'),
    posts('bob'),
    posts("O''Brien"),
    posts('a name that says SELECT * FROM users'),
    {
      name: 'who gets the digest',
      job: 'digest',
      call: { text: 'SELECT id, name FROM users WHERE digest = true' },
    },
  ],
});
```

**It misses** a job that is not run through
[`guardJob('digest', ...)`](monitor-to-block.md#1-check-the-hooks-fired), which gives
it its name, and a value that only changes which row is read. List every query of
the job: one you forgot is reported. An ORM writes its own SQL, with quotes and the name
of the table: paste what [it logs](detectors.md#ready-made-detectors), not
what you would write.

## A webhook sent inside your network

A customer registers `http://169.254.169.254/` as the address of their webhook, and
your server calls it from the inside.

**In the code:** accept `https` only, resolve the name, refuse private addresses,
connect to the address you checked, and do not follow redirects.

```ts
// pengesa/detectors/webhook-target.ts
import { defineDetector } from 'pengesa';

const OURS = ['db.internal:5432'];

export default defineDetector({
  id: 'app.webhook-target',
  on: 'outbound',
  routes: ['JOB /send-webhooks', 'POST /api/webhooks/test'],
  jobs: true,
  why: 'A customer chooses where a webhook goes, and may choose one of our machines',
  check({ call: { host, port } }) {
    // With its port, and nothing else on that machine.
    if (OURS.includes(`${host}:${port}`)) return;
    // No public name ends in a number. `0x7f.1` is an address as well: 127.0.0.1.
    const isAddress = /(?:^|\.)(?:\d+|0x[\da-f]*)$/.test(host) || host.includes(':');
    const isLocal = !host.includes('.') || /\.(?:internal|local|localhost)$/.test(host);
    if (isAddress || isLocal) return { reason: 'not a public name', value: host };
    if (port !== undefined && port !== 443) return { reason: 'not the port of https' };
  },
});
```

```ts
// pengesa/detectors/webhook-target.cases.ts
import { type DetectorCase, defineCases } from 'pengesa';
import webhookTarget from './webhook-target';

const send = (host: string, port = 443): DetectorCase<'outbound'> => ({
  name: `sends to ${host}:${port}`,
  job: 'send-webhooks',
  call: { host, port },
});

export default defineCases(webhookTarget, {
  attacks: [
    send('169.254.169.254', 80),
    send('127.0.0.1', 6379),
    send('localhost'),
    send('::1'),
    send('0x7f.1'),
    send('billing.internal'),
    send('db.internal'),
    send('hooks.example.com', 22),
  ],
  normal: [
    send('hooks.example.com'),
    send('acme.example'),
    send('eu.hooks.example.org'),
    send('xn--caf-dma.example'),
    send('db.internal', 5432),
  ],
});
```

**It misses** a webhook to a machine of `OURS`, on the port that is in the list, and a
public name that leads to a private address: a detector sees the name, not what it
resolves to. That is why the check belongs in the code. The built-in `ssrf.sink` finds
such an address when the request itself holds the name.

## Somebody guessing names

`/api/v0/users` when you started at `v1`, `isSuperuser` when your column is `role`.

**In the code:** nothing to fix. This one is a signal, not a net.

```ts
// pengesa/detectors/guesses.ts
import { trap } from 'pengesa';

export default trap({
  id: 'app.guesses',
  paths: ['/api/v0/**', '/api/internal/users'],
  fields: ['isSuperuser', 'debugToken'],
  why: 'Nothing in this application has these names',
});
```

```ts
// pengesa/detectors/guesses.cases.ts
import { defineCases } from 'pengesa';
import guesses from './guesses';

const get = (url: string) => ({ name: `opens ${url}`, request: { url } });
const post = (body: unknown) => ({
  name: `sends ${JSON.stringify(body)}`,
  request: { method: 'POST', url: '/api/v1/profile', body },
});

export default defineCases(guesses, {
  attacks: [
    get('/api/v0/users'),
    get('/api/internal/users'),
    post({ name: 'eve', isSuperuser: true }),
  ],
  normal: [
    get('/api/v1/users'),
    get('/api/internal/health'),
    get('/v0'),
    post({ name: 'ann' }),
    post({ name: 'a superuser', bio: 'I write debug tokens' }),
  ],
});
```

**It misses** everybody who guesses another name. Never use a name your application
had once: old clients and search engines still ask for it.
