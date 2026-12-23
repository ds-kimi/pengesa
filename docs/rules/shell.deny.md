# `shell.deny`: a program that is not on your list

This list stops an exploit that starts a program. It does not stop code that already runs in
your process: that code can unhook pengesa, read your files and open connections. For
connections there is [`outbound.allow`](../guides/configuration.md#outbound-allow-list).

You gave pengesa the list of programs that your app starts. It was about to start another
one, while it served a request.

With this list:

```js config
commands: { allow: ['ffmpeg'] },
```

Reported:

```text reported shell.deny
runs ffmpeg -i in.mp4 out.webm; id
```

Not reported:

```text allowed shell.deny
runs ffmpeg -i "my film.mp4" out.webm 2>&1
```

## Attack or false alarm

- **`sh`, `curl`, `wget`, `id`, `base64`, or a path in `/tmp`**: an attack, and the attacker already
  runs code. A hole in a framework is used like this: nothing of the command is in the
  request, so [`shell.sink`](shell.sink.md) has nothing to find.
- **A program that you know**, started by your code or by a package: a false alarm. Add it to
  the list.
- **"A command line that cannot be read whole"**: it holds `$( )`, parentheses, a
  here-document or a variable set in front. Such a line can start anything, so no list lets it
  through. If it is yours, use `execFile` with the arguments as a list.

## What to do now

1. Find the code that started the program. The event names the route, and the line of your
   code when it can be told.
2. If it is yours, add the program as the call writes it. `npx pengesa doctor` prints the
   list to paste.
3. If nobody knows it, treat the server as open: look for new processes and files, change the
   secrets it could read, and update your framework.

## Change what the rule does

This rule is preview: it reports, with `mode: 'block'` too. To refuse:

```js config
commands: { allow: [] },
rules: { 'shell.deny': 'block' },
```

Back to reporting, or let one route start what it wants:

```js config
commands: { allow: [] },
rules: { 'shell.deny': 'monitor' },
allow: [{ path: '/admin/terminal', rules: ['shell.deny'] }],
```

## What it misses

- An attack that starts no program: one that reads a file and sends it away.
- What a program on the list does. `node`, `sh`, `env`, `find` and `git` can start others.
- Programs started outside a request or a job, at start-up or by a timer.

The details are in [limits](../limits.md#programs-the-app-may-start).
