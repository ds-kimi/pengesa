# `outbound.deny`: a connection to a host that is not on your list

You gave pengesa the list of hosts that your app connects to. It was about to connect to
another one, during a request.

With this list:

```js config
outbound: { allow: ['api.stripe.com', '*.example.com', 'db.internal:5432'] },
```

Reported:

```text reported outbound.deny
connects to files.example.net:443
```

Not reported:

```text allowed outbound.deny
connects to cdn.example.com:443
```

## Attack or false alarm

- **A host you never heard of**: find out which code opened it. A dependency that sends your
  data away looks like this, and so does an attacker who already runs code.
- **A new service that you just added**: a false alarm. Add it to the list.
- **A bare name when the list has `*.example.com`**: the star stands for subdomains, and not
  for `example.com` itself. Add both.
- **An address instead of a name**: a client that looks the name up by itself connects to the
  address. Add the address.

## What to do now

1. Find the code that opened the connection. The event names the route.
2. If it is yours, add the host. `npx pengesa doctor` lists the hosts that the app connected
   to and that the list does not cover.
3. If nobody knows it, set the rule to block, and read what changed in your dependencies
   since the last clean day.

## Change what the rule does

This rule is stable: with `mode: 'block'` it refuses. To refuse while everything else only
reports:

```js config
outbound: { allow: ['api.stripe.com'] },
rules: { 'outbound.deny': 'block' },
```

Back to reporting:

```js config
outbound: { allow: ['api.stripe.com'] },
rules: { 'outbound.deny': 'monitor' },
```

## What it misses

- Connections made outside a request, at start-up or by a timer: `doctor` notes them, and
  nothing refuses them.
- A connection that was already open and is used again.
- What is behind an outbound proxy: only the proxy is seen.

The details are in [limits](../limits.md#outbound-allow-list).
