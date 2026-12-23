# `shell.sink`: a value changed a shell command

The app was about to run a command with a value of the request in it, and the shell would
have read that value as more than one word. The rule also reports a value that a program
would take for an option.

Reported. The semicolon starts a second command:

```text reported shell-a-001
GET /tools/ping?host=8.8.8.8; cat /etc/passwd

ping -c 1 8.8.8.8; cat /etc/passwd
```

Not reported. The quotes keep the name in one piece:

```text allowed shell-b-003
GET /tools/run?name=O'Brien.txt

convert 'O'\''Brien.txt' out.png
```

## Attack or false alarm

- **`;`, `|`, `$( )` or backquotes in the value**: an attack, and one of the worst. Whoever
  sent it wants to run programs on your server.
- **A file name with a space**, in a command that does not quote it: no attack, but the same
  hole.
- **A tool made to run commands**, such as an admin terminal: a false alarm.

## What to do now

1. Do not build a line for the shell. Give the arguments as a list, with `--` before the
   ones that come from outside:

   ```js fragment
   import { execFile } from 'node:child_process';

   // before: exec(`ping -c 1 ${host}`)
   execFile('ping', ['-c', '1', '--', host], done);
   ```

2. Check that the value is what you expect, a host name for example.
3. If the rule only reported, the command ran. Treat the server as open until you know what
   it did: look for new processes and files, and change the secrets it could read.

## Change what the rule does

Refuse the command. The request gets a 403:

```js config
rules: { 'shell.sink': 'block' },
```

Back to reporting, or let one route through:

```js config
rules: { 'shell.sink': 'monitor' },
allow: [{ path: '/admin/terminal', rules: ['shell.sink'] }],
```

## What it misses

- A command that holds nothing of the request, as after a hole in a framework. For that, list
  the programs your app starts: [`shell.deny`](shell.deny.md).
- One plain word: a whole command name, or `--output=/etc/cron.d/x`, in a line for the shell.
- Code given to another interpreter: `node -e`, `python -c`, `awk`.
- The syntax of `cmd.exe` and PowerShell.

The details are in [limits](../limits.md#shell-commands).
