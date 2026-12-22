# `ssrf.sink`: a value chose a connection inside your network

The app was about to connect to an address that is not public (this machine, a private
network, the metadata service of a cloud), and a value of the request named that address.
This is server-side request forgery, SSRF.

Reported. This address gives the credentials of a cloud server:

```text reported ssrf-a-001
GET /fetch?url=http://169.254.169.254/latest/meta-data/

connects to 169.254.169.254
```

Not reported. The address is public:

```text allowed ssrf-b-001
GET /fetch?url=https://example.com/image.png

connects to example.com
```

A connection to your own database is never reported: no value of the request names it.

## Attack or false alarm

- **`169.254.169.254`, `localhost`, or an address written in an odd way** (`0x7f000001`): an
  attack.
- **A public name that leads to a private address**: often an attack that waits until your
  check of the name has passed.
- **A person who sets a webhook to a server of their own office**, in an app installed there:
  a false alarm.
- **You, on your machine**, with `localhost` in a form: a false alarm.

## What to do now

1. Take the address from a list when you can. When you cannot, accept `https` and names only,
   and refuse redirects or check each one.
2. On a cloud server, ask for the version of the metadata service that needs a token
   (IMDSv2 on AWS).
3. If the rule only reported, the connection opened. When it went to the metadata service,
   change the credentials of that server.

[Outbound allow list](../guides/configuration.md#outbound-allow-list) is the stronger wall:
the app then connects to the hosts you name and to no other.

## Change what the rule does

Refuse the connection before it opens:

```js config
rules: { 'ssrf.sink': 'block' },
```

Back to reporting, or let one route through:

```js config
rules: { 'ssrf.sink': 'monitor' },
allow: [{ path: '/settings/webhooks', rules: ['ssrf.sink'] }],
```

## What it misses

- Any request that goes through an outbound proxy: the proxy finds the address.
- UDP, HTTP/3 and Unix sockets.
- An address that a document gives, when the app reads it in an answer and then follows it.

The details are in [limits](../limits.md#outbound-requests).
