---
"pengesa": minor
---

`pengesa skills` copies five skills for coding agents into a project: set pengesa up, forge detectors for an app that exists, keep them up to date with each change, review a pull request, and respond to an event. It shows what it writes and asks first, and does not write or delete through a link that leads out of the project. `--instructions` adds a short block to `AGENTS.md` or `CLAUDE.md` so that an agent reads the rules of the app before it changes a route, and `--remove` takes everything out. `pengesa forge map --units` and `--unit <id>` cut an app into pieces to read in one go. The commands also finish their work when the program that reads their output stops early, as in `pengesa skills --yes | head`.
