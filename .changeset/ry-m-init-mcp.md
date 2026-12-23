---
"pengesa": patch
---

`pengesa init` in an MCP server without a web framework writes a `pengesa.mjs` that reports on stderr. The one it wrote put a line of pengesa on stdout, which belongs to the protocol.
