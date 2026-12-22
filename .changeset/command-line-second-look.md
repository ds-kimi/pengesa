---
"pengesa": patch
---

Command line:

- `pengesa replay` judges `code` and `tenant` calls by `code.sink` and `tenant.sink`. It said that no hook makes them, and never showed one as blocked.
- `pengesa init` names the preload file that is there (`pengesa.js`, `pengesa.cjs`) in the start script it prints, where it named a file that did not exist. In a package of a workspace, it speaks the package manager of the workspace.
- Events of several files come in the order of their time, in the dashboard, `report` and `ai`. The latest ones were those of the file named last.
- The dashboard shows what the app writes while it reads a large file at the start.
- `pengesa dashboard --ingest` with an empty `--secret` makes a secret. It left ingest off and said nothing.
- `pengesa report` refuses a period that ends before it starts, and writes no terminal code in the file of `--out`.
