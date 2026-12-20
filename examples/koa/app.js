import Database from 'better-sqlite3';
import Koa from 'koa';
import { guard, pengesa } from 'pengesa/koa';

const app = new Koa();
app.use(pengesa({ mode: 'block' })); // first

const db = guard(new Database(':memory:'));
db.exec("CREATE TABLE users (name TEXT); INSERT INTO users VALUES ('ann'), ('bob')");

// Built by string concatenation on purpose, to have something to block.
app.use((ctx) => {
  const name = String(ctx.query.name ?? '');
  ctx.body = db.prepare(`SELECT name FROM users WHERE name = '${name}'`).all();
});

app.listen(3000, () => console.log('http://localhost:3000/?name=ann'));
