# `path.sink`: a value climbed out of a folder

The app was about to open a file, and a value of the request led there: it went up with
`..`, it was itself a full path, or it was the name of a file that holds secrets, such as
`.env`, `.npmrc` or `id_rsa`.

Reported:

```text reported path-a-001
GET /download?file=../../etc/passwd

/var/www/uploads/../../etc/passwd
```

Not reported. The two dots belong to a name, and nothing climbs:

```text allowed path-b-005
GET /download?file=notes..txt

/var/www/uploads/notes..txt
```

## Attack or false alarm

- **A known file at the end** (`etc/passwd`, `.env`, `.git/config`): an attack.
- **`../..` alone, on a route that opens no file from the request**: the rule reports any file
  opened during that request. The request is a probe, and the file is probably yours.
- **A file manager that takes full paths on purpose**: a false alarm.

## What to do now

1. Resolve the path, then check that it is still in the folder:

   ```js fragment
   import { resolve, sep } from 'node:path';

   const file = resolve(folder, name);
   if (!file.startsWith(resolve(folder) + sep)) return res.status(404).end();
   ```

2. Better: do not take names from the client. Give each file an id, and look the path up.
3. If the rule only reported, the file was opened. If it held secrets, change them.

## Change what the rule does

Refuse to open the file:

```js config
rules: { 'path.sink': 'block' },
```

Back to reporting, or let one route through:

```js config
rules: { 'path.sink': 'monitor' },
allow: [{ path: '/admin/files/**', rules: ['path.sink'] }],
```

## What it misses

- One single `..`, once the app has applied it.
- Another file of the same folder that nobody should read, such as `users.db`: only a few names
  are known to hold secrets.
- A value that the app rewrote: `....//` that becomes `../` after a filter.
- `stat`, `access` and `exists`, which are not hooked. They tell whether a file exists.
- Symbolic links, which the file system follows after the check.

The details are in [limits](../limits.md#file-paths).
