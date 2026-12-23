# `input.untracked`: a request too large to be compared in full

A request carried more than pengesa could compare: a body over 1 MB, a body in an encoding it
cannot read, or so many values that the time for them was up. Then the app made a dangerous
call, such as a query. What was read was compared with the call, and nothing matched. The rest
was not compared. The event names the limit that was met.

Many values alone are no reason: past the 1,000 that are kept of a body, all of them are still
compared with a query, a command, a connection or compiled code. Only a check that goes by the
names of fields (MongoDB, Prisma filters) has the 1,000 and no more.

So the event does not say that something bad was in the request. It says that nobody looked
at a part of it.

## Attack or false alarm

- **An upload, an import, a large editor**: a false alarm.
- **A small form that suddenly sends megabytes**, or thousands of fields with odd names: hiding
  an attack behind padding is a known way around tools like this one.

## What to do now

1. Set a limit on the size of a body where the app needs little:

   ```js fragment
   app.use('/api/login', express.json({ limit: '10kb' }));
   ```

2. Where large bodies are normal, let pengesa read more of them. It costs memory and time. This
   raises the size only: the number of values and the time to compare them are fixed limits.

## Change what the rule does

Read up to 5 MB:

```js config
body: { maxBytes: 5 * 1024 * 1024 },
```

Refuse the call instead, and let the upload through:

```js config
rules: { 'input.untracked': 'block' },
allow: [{ path: '/api/import', rules: ['input.untracked'] }],
```

Back to reporting:

```js config
rules: { 'input.untracked': 'monitor' },
```

## What it misses

Values longer than 8 kB are compared only as they were sent, and not in the forms that an app
gives them, such as decoded text. That is not reported.

The details are in [limits](../limits.md#input-that-is-not-tracked).
