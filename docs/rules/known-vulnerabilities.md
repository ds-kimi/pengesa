# `cve` rules: requests made for a known vulnerability

Somebody sent a request in the shape of a published attack on Next.js or React. The rule only
runs when the version you installed is open to it, or when pengesa could not read the
version. So start with the version, and not with the event:

```sh
npm ls next react-server-dom-webpack react-server-dom-turbopack react-server-dom-parcel
```

`npx pengesa doctor` compares it with the advisories, and names the release that has the fix.

**These rules are a net and never the fix.** They know the shape of the public attacks. Update
first. Each rule has a page with the versions and with what to do when you cannot update today.

## `cve.2025-29927`: Next.js skips its middleware

A request that carries a header which Next.js keeps for itself, repeated until it skips the
middleware. A sign-in check that lives only there is skipped too.

Not reported, because Next.js sends it itself when middleware calls its own app:

```text allowed cve-b-001
GET /api/session
x-middleware-subrequest: middleware
```

[Am I affected by CVE-2025-29927, and how do I fix it?](../cve/cve-2025-29927.md)

## `cve.2025-55182`: code runs through a Server Function

A body in the shape of the attack known as React2Shell. It runs code on the server, with no
sign-in.

**On a Node server this rule does not see the body yet**, so it reports nothing there. It runs
in `withPengesa` on an Edge runtime, and in `pengesa/fetch`. Do not count on it.

[Am I affected by CVE-2025-55182, and how do I fix it?](../cve/cve-2025-55182.md)

## `cve.2026-29057`: a second request hidden in a first

A `DELETE` or `OPTIONS` request sent in chunks. It matters only when your app rewrites
addresses to another server. The same request is legal, so one event is a weak sign.

Not reported, because its length is known:

```text allowed cve-b-028
DELETE /api/items/4
content-length: 11

{"hard":true}
```

[Am I affected by CVE-2026-29057, and how do I fix it?](../cve/cve-2026-29057.md)

## Change what they do

Refuse the request, until the update is out:

```js config
rules: { 'cve.2025-29927': 'block' },
```

Back to reporting, or let one route through:

```js config
rules: { 'cve.2025-29927': 'monitor' },
allow: [{ path: '/api/files/**', rules: ['cve.2026-29057'] }],
```

What they miss is in
[limits](../limits.md#rules-for-known-vulnerabilities-protocol-abuse-and-probes).
