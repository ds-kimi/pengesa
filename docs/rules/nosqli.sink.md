# `nosqli.sink`: a request added an operator to a MongoDB filter

A field of the request carried a MongoDB operator, such as `$ne` or `$gt`, and that operator
reached the filter of a query. The rule also reports a value that breaks out of the
JavaScript of `$where`.

Reported. The password is no longer compared, it only has to be different from nothing:

```text reported nosqli-a-001
POST /api/login

{"username": "admin", "password": {"$ne": null}}

{"username":"admin","password":{"$ne":null}}
```

Not reported. The app wrote the operator itself, around a plain value:

```text allowed nosqli-b-007
POST /api/items

{"name": "ada"}

{"age":{"$gte":18},"name":"ada"}
```

## Attack or false alarm

- **An operator where the app expects text**, often on a sign-in or a reset form: an attack.
- **A search API that takes MongoDB filters from its clients on purpose**: a false alarm for
  the rule, and a risk to look at. The client chooses what is read.
- **An operator that your own filter also uses with no value under it**, such as
  `deletedAt: { $ne: null }`: it is reported when the request names the same operator. The
  request is still an odd one.

## What to do now

1. Check the type before the query: a password is a string.

   ```js fragment
   if (typeof req.body.password !== 'string') return res.status(400).end();
   ```

   A schema (zod, valibot, or the types of Mongoose) does the same for every field.
2. For a sign-in route, look at which accounts were opened around the time of the event.

## Change what the rule does

Refuse the query:

```js config
rules: { 'nosqli.sink': 'block' },
```

Back to reporting, or let one route through:

```js config
rules: { 'nosqli.sink': 'monitor' },
allow: [{ path: '/api/reports/query', rules: ['nosqli.sink'] }],
```

## What it misses

- A dangerous regular expression inside a `$regex` that the app wrote.
- A value that the app changed before the query, a rounded number for example.
- Other document databases: only the operators of MongoDB are known.

The details are in [limits](../limits.md#mongodb-filters).
