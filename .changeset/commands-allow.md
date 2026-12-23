---
"pengesa": minor
---

`commands: { allow: ['ffmpeg'] }` lists the programs your app may start while it serves a request or a job. Any other is reported under the new rule `shell.deny`, and refused with `rules: { 'shell.deny': 'block' }`. Most apps start none: `allow: []`.

It is for the step after a hole in a framework, when an exploit starts a program and nothing of the command is in the request. It does not hold back code written to get around pengesa, which can unhook it.

- `ffmpeg` allows that name, `/usr/bin/git` that exact path. In a line for a shell, every program has to be on the list, and a line that cannot be read whole is not let through.
- `fork()` counts as `node`, or as the `execPath` it is given.
- `pengesa doctor` lists the programs that were started, and prints the list to paste.
- Not set, nothing is checked. The rule is `preview`. Set to `'block'` without a list, or given where there is no Node server to hook, pengesa says at startup that it does nothing.

<!-- Nothing to tell: commands.allow is in docs/features.json, this only says when it does nothing -->
