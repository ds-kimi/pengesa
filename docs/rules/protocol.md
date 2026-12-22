# `protocol` rules: requests that misuse HTTP

These four rules look at the shape of a request and not at what it asks for. No normal client
sends such a request, but proxies and old libraries sometimes do. They all ship on report.

If every request is reported, something of yours does it: a proxy, a platform, a library.
If only a few are, look at the client.

## `protocol.internal-header`: a header that only Next.js writes

```text reported protocol-a-007
GET /admin
x-matched-path: /admin
```

Headers that the browser part of Next.js sends are left alone:

```text allowed protocol-b-008
GET /dashboard
x-middleware-prefetch: 1
```

**Attack or false alarm.** Several ways around the middleware of Next.js start with such a
header. Some hosting platforms also write them, on every request, between their router and
your app.

**What to do.** Update Next.js. Remove these headers in the proxy in front of the app. Check
who may see a page in the page itself, and not only in the middleware.

## `protocol.method-override`: a method that hides another

```text reported protocol-a-014
GET /api/users/7
x-http-method-override: DELETE
```

A form library that sends a `POST` and means `PATCH` is left alone:

```text allowed protocol-b-001
POST /api/users/7
x-http-method-override: PATCH

{"name":"Ada"}
```

**Attack or false alarm.** On a `GET`, the header is there to pass a proxy or a check that
only looks at the real method. Some old clients do it for a harmless reason.

**What to do.** Remove the method-override library if no form needs it. If one does, accept
the override on `POST` only.

## `protocol.null-byte`: a character that cuts text short

```text reported protocol-a-023
GET /download?file=report.pdf%00.exe
```

Text about the character is left alone:

```text allowed protocol-b-020
GET /search?q=\0 in C strings
```

**Attack or false alarm.** Nobody types a NUL character. Its use is to make a check see one
file name and the system another. Node refuses it in file names; native libraries may not. A
broken upload client is the harmless case.

**What to do.** Refuse names that hold one where you take uploads.

## `protocol.oversized-header`: a header no client needs

One header over 4,096 characters, or more than 100 of them. Cookies, sign-in tokens, the
address of the previous page and the state of the Next.js router are often long, and are left
alone.

**Attack or false alarm.** Padding hides something from tools that stop reading early, or
looks for the limit of your server. A company proxy that adds a long header is the harmless
case.

**What to do.** Look at the name of the header in the event. If it comes from your own
network, allow its address.

## Change what they do

Refuse, one rule at a time, after some days with no false alarm:

```js config
rules: { 'protocol.null-byte': 'block' },
```

Back to reporting, or without the requests of one address:

```js config
rules: { 'protocol.null-byte': 'monitor' },
allow: [{ ip: '198.51.100.20', rules: ['protocol.oversized-header'] }],
```

What they miss is in
[limits](../limits.md#rules-for-known-vulnerabilities-protocol-abuse-and-probes).
