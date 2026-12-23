---
"pengesa": minor
---

`guardTool('get_diff', handler)` checks what a model sends to a tool of an MCP server or of an AI app, at every command, query, file and connection the tool reaches. It is `guardJob` with the first argument marked by `untrusted`, and keeps the types of the handler.

- An event has the method `JOB` and the name of the tool as its path.
- Called while a request is served, the tool keeps its user and its tenant, so `tenant.sink` and `deny.users` hold there. A detector looks into a tool only with `jobs: true`.
- An absolute path given by the model is left alone; `..` and secret files are not. In a server over HTTP the path is a value of the request too, and is reported.
- On a server that talks over stdin and stdout, send what pengesa writes to stderr: `install(config, { log: console.error, sinks: [stdoutSink(console.error)] })`. `guardTool` says so once when you have not.
- `pengesa forge map` lists the tools of the MCP SDK and of the AI SDK with the calls they may reach, and `forge check --changed` asks about new ones.
- Do not wrap a tool made to run any command or any query: each use of it would be reported.

<!-- Nothing to tell: tools is in docs/features.json already, this only says what a server over HTTP reports -->
