# `probe` rules: somebody looks for files you should not have

A client asked for something that a Node app has no reason to serve, to find out what your
server runs or leaks. Every public server gets such requests, all day. The event is about who
scans you, and not about a hole.

**One thing to check: what did your app answer?** A 404 is the end of it. If a file was
served, that is urgent: remove it, and change every secret in it.

## `probe.dotenv`: an environment file

```text reported probe-a-001
GET /.env
```

```text allowed probe-b-006
GET /blog/how-to-use-.env-files
```

**If it was served:** change every key in it, starting with the database and the payment
provider. Keep the file out of the public folder and out of the image you deploy.

## `probe.vcs`: the history of your code

```text reported probe-a-013
GET /.git/config
```

```text allowed probe-b-011
GET /blog/git-config-tips
```

**If it was served:** the whole code can be rebuilt from this folder, with every secret that
was ever committed. Stop deploying `.git`.

## `probe.secrets`: keys, dumps and backups

```text reported probe-a-025
GET /backup.sql
```

```text allowed probe-b-018
GET /downloads/report.zip
```

**If it was served:** change what was in it. A dump of the database is a leak of the data of
your users, with the duties that come with it.

## `probe.cms`: the sign-in of WordPress and others

```text reported probe-a-030
GET /wp-login.php
```

```text allowed probe-b-014
GET /wp-json/wp/v2/posts
```

**If it was served:** you do run one of these next to your app. Allow its paths here, and
protect it with its own tools.

## `probe.server-tools`: admin and debug pages

```text reported probe-a-037
GET /actuator/env
```

```text allowed probe-b-004
GET /api/env
```

**If it was served:** close the page to the internet. `/actuator/env`, for one, shows the
settings of a Spring application.

## `probe.scanner-agent`: a tool that says its name

```text reported probe-a-045
GET /
user-agent: sqlmap/1.9.9#stable (https://sqlmap.org)
```

```text allowed probe-b-039
GET /
user-agent: curl/8.11.1
```

**If you did not order a scan:** somebody uses a ready-made tool, and did not hide it. Look at
the other events of the address.

## Change what they do

Refuse them. The client gets a 403 where it would have got a 404, so this mostly saves
your app the work:

```js config
rules: { 'probe.dotenv': 'block', 'probe.vcs': 'block', 'probe.secrets': 'block' },
```

Back to reporting, or let through a path that you do serve:

```js config
rules: { 'probe.dotenv': 'monitor' },
allow: [{ path: '/phpmyadmin/**', rules: ['probe.cms'] }],
```

To hear about a scan once and not for each file, watch [`wave.scan`](wave.scan.md).

## What they miss

They are lists. A file that is not on them is not reported, and a scanner that calls itself a
browser is not recognised. One false alarm is known: a page whose address holds
`etc/passwd`, such as an article about it.

The details are in
[limits](../limits.md#rules-for-known-vulnerabilities-protocol-abuse-and-probes).
