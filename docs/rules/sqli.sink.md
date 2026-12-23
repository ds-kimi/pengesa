# `sqli.sink`: a value changed a SQL query

pengesa found a value of the request in a query, and that value was more than one piece of
it: it closed a string, added a condition, or started a second statement.

Reported, because the text after the first quote is read as SQL:

```text reported sqli-a-001
GET /search?q=' OR '1'='1

SELECT id, name FROM users WHERE name = '' OR '1'='1' ORDER BY id
```

Not reported. The app escaped the quote, so the name is one string:

```text allowed sqli-b-001
GET /search?q=O'Brien

SELECT id, name FROM users WHERE name = 'O''Brien' ORDER BY id
```

## Attack or false alarm

Look at the `value` and the `key` of the event.

- **SQL in the value** (`OR 1=1`, `UNION SELECT`, `--`): somebody is trying. The report also
  means that your query is open: a value that was escaped or bound is never reported for
  what it says.
- **An ordinary value with a quote** (`O'Brien`): no attack, but the same hole. The query
  breaks for this person, and the next one can use it.
- **A page where users write SQL on purpose**, such as an admin console: a false alarm.
- **Two or three punctuation characters** that are also in your own query: a known
  [false alarm](../limits.md#false-positives).

## What to do now

1. Find the query. The event names the route.
2. Send the value as a parameter, not as text:

   ```js fragment
   // before: `SELECT id, name FROM users WHERE name = '${name}'`
   await db.query('SELECT id, name FROM users WHERE name = $1', [name]);
   ```

3. A column name or a sort order cannot be a parameter. Take it from a list in your code.
4. If the rule only reported, the query ran. Look at what it returned before you close the
   ticket.

## Change what the rule does

Refuse the query. The request gets a 403:

```js config
rules: { 'sqli.sink': 'block' },
```

Back to reporting, or let one route through:

```js config
rules: { 'sqli.sink': 'monitor' },
allow: [{ path: '/admin/sql-console', rules: ['sqli.sink'] }],
```

## What it misses

- A value that is one word or one number, written without quotes: `ORDER BY ${sort}`.
- A value that your code cut, reversed or decrypted before the query.
- A value read back from the database, unless you mark it with `untrusted()`.
- A driver that is not hooked. `npx pengesa doctor` lists the ones that are.
  Prisma needs `guard(new PrismaClient())`.

The details are in [limits](../limits.md#the-value-has-to-be-found).
