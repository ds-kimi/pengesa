# Lists you set: addresses, users and user agents

You wrote a list, and a request was on the wrong side of it. These rules do nothing until
they are configured, so there is no attack to recognise: the question is whether the list is
right.

All four are stable: with `mode: 'block'` they refuse with a 403.

## `ip.deny`: an address you refuse

```js config
deny: { ips: ['203.0.113.0/24'] },
```

Reported:

```text reported ip.deny
GET /account
client: 203.0.113.7
```

Not reported:

```text allowed ip.deny
GET /account
client: 198.51.100.20
```

**When a real person is refused:** mobile networks and offices put many people behind one
address, and addresses change hands. Keep the ranges small and take old ones out. Behind a
proxy, set [`trustProxy`](../guides/configuration.md#the-client-address), or the address is
the one of the proxy.

## `ip.restrict`: a path that only some addresses may reach

```js config
restrict: [{ path: '/admin/**', ips: ['10.0.0.0/8'] }],
```

Reported:

```text reported ip.restrict
GET /admin/users
client: 203.0.113.7
```

Not reported:

```text allowed ip.restrict
GET /admin/users
client: 10.1.2.3
```

**When a colleague is refused:** they are at home, or their VPN is off. **When everybody is
refused**, or nobody, `trustProxy` is not set and every client has the address of the proxy.
The list does not replace a sign-in on these pages.

## `user.deny`: a user you refuse

```js config
deny: { users: ['user_42'] },
```

Reported, once `setUser` has named the user:

```text reported user.deny
GET /account
user: user_42
```

Not reported:

```text allowed user.deny
GET /account
user: user_43
```

**Routes that never call [`setUser`](../guides/configuration.md#naming-the-user)** are open to
this person. To close an account for good, do it where people sign in.

## `ua.deny`: a user agent you refuse

```js config
deny: { userAgents: ['group:ai-crawlers', 'badclient'] },
```

Reported:

```text reported ua.deny
GET /blog/post
user-agent: Mozilla/5.0 (compatible; GPTBot/1.3; +https://openai.com/gptbot)
```

Not reported. Every crawler may read which pages it is asked to leave alone:

```text allowed ua.deny
GET /robots.txt
user-agent: Mozilla/5.0 (compatible; GPTBot/1.3; +https://openai.com/gptbot)
```

**A user agent is what the client says.** A crawler that calls itself a browser passes. If a
real person is refused, one of your words is too short: `bot` is also in names of phones.

## Turn one off, or let one address through

Each of the four takes the same settings. To only report:

```js config
deny: { ips: ['203.0.113.0/24'] },
rules: { 'ip.deny': 'monitor' },
```

To let one address through a list:

```js config
restrict: [{ path: '/admin/**', ips: ['10.0.0.0/8'] }],
allow: [{ ip: '198.51.100.20', path: '/admin/**', rules: ['ip.restrict'] }],
```

What these lists cannot do is in limits:
[address restriction](../limits.md#per-route-address-restriction),
[user agents](../limits.md#user-agent-deny-list).
