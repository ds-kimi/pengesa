// Koa 2 under an alias, typed as Koa 3 in app.ts.
declare module 'koa2' {
  const Koa: unknown;
  export default Koa;
}
