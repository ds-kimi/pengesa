---
"pengesa": patch
---

`forge map` says more of what it cannot list: files and folders that may not be opened (on Windows such a file ended the map), servers given a named function, options or a `request` listener, Workers that `export default { fetch }`, `param('id', load)` of Express, routes of Next.js without a handler it can find, and files in `routes/public/` that nothing imports. It lists routes with rare methods such as `search('/x', show)` and icons such as `icon1.tsx`, and reads a `package.json` that starts with a byte order mark.
