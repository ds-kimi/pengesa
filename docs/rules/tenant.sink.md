# `tenant.sink`: a query without the account of the request

You told pengesa which account a request works for, with `setTenant`. Then a query ran on a
table of yours without that account in its condition, or with another one. Somebody may read
or change the rows of another customer.

With `tenant.setting`, for an app on the row-level security of Postgres, it means that the
database was not told that account when the query ran, or that no policy holds the app.

It does nothing until you [set `tenant`](../guides/configuration.md#tenant-isolation).

Reported. Whoever knows the number gets the invoice:

```text reported tenant-a-001
GET /invoices/2

SELECT * FROM invoices WHERE id = $1
values: 2
account of the request: t1
```

Not reported:

```text allowed tenant-b-001
GET /invoices/2

SELECT * FROM invoices WHERE id = $1 AND tenant_id = $2
values: 2, t1
account of the request: t1
```

## Attack or false alarm

This rule finds a hole in the code more often than an attack. Look at the query.

- **The condition on the account is missing**: a real bug, whoever sent the request.
- **The query works across accounts on purpose**, an admin page or a statistic: a false
  alarm. Run it in `withoutTenant`.
- **The table has no such column**: a false alarm. Put it in `ignore`.
- **The reason says `unsure`**: the query is too complex for the check. It is reported and
  never refused. Read it once.

With `tenant.setting`, the reason says what is wrong:

- **`is not set on this connection`**: the query ran outside the transaction that was told the
  account. Correct policies then show it no row: look at what the route answers.
- **`holds another tenant`**: a real bug, and the rows of another customer were readable.
- **`row-level security is off`**, **`the role of the app is a superuser`**, **`owns`**: the
  policies filter nothing there. `npx pengesa doctor` prints the SQL that repairs it.
- **The table has no account, or belongs to a library**: a false alarm. Put it in `ignore`.

## What to do now

1. Add the account to the query, with the id from the session and not from the request:

   ```js fragment
   await db.query('SELECT * FROM invoices WHERE id = $1 AND tenant_id = $2', [
     id,
     session.accountId,
   ]);
   ```

   With row-level security, tell the database in the same transaction instead:

   ```js fragment
   await client.query('BEGIN');
   await client.query("SELECT set_config('app.tenant_id', $1, true)", [session.accountId]);
   await client.query('SELECT * FROM invoices WHERE id = $1', [id]);
   await client.query('COMMIT');
   ```

2. Look at past requests to the route: ids tried one after the other mean that somebody
   found it before you.

## Change what the rule does

Refuse the query:

```js config
tenant: { column: 'tenant_id', tables: ['invoices', 'projects'] },
rules: { 'tenant.sink': 'block' },
```

The same with row-level security:

```js config
tenant: { setting: 'app.tenant_id', ignore: ['plans'] },
rules: { 'tenant.sink': 'block' },
```

Back to reporting, without one table:

```js config
tenant: { column: 'tenant_id', ignore: ['plans'] },
rules: { 'tenant.sink': 'monitor' },
```

## What it misses

- Requests that never call `setTenant`.
- With `column`, an `UPDATE` that moves a row to another account.
- With `setting`, whether a policy is written correctly, and any driver but `pg` and Neon's
  `Pool` and `Client`.
- In `better-sqlite3` and `node:sqlite`, the value of a parameter: the statement is read before
  its values are known.

The details are in [limits](../limits.md#tenant-isolation).
