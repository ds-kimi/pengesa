# Koa with pengesa

One middleware, mounted first. `app.js` builds a query by string
concatenation on purpose, to have something to block.

## Run it

```sh
pnpm install && pnpm build      # at the root of the repository
cd examples/koa
npm install
npm start
```

Then:

```sh
curl 'http://localhost:3000/?name=ann'           # [{"name":"ann"}]
curl -i "http://localhost:3000/?name=x'%20OR%20'1'='1"   # 403
```
