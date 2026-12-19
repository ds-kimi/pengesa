import Database from 'better-sqlite3';
import { COUPONS, PRODUCTS, SCHEMA, USERS } from './seed';

type Db = InstanceType<typeof Database>;

// In memory, so the demo needs no setup and every start is a clean shop.
// Next may load this module once per route bundle; the global keeps one
// database per process, or a coupon applied in an action would not be seen
// by the cart route.
const KEY = Symbol.for('pengesa-demo.db');

function open(): Db {
  const db = new Database(':memory:');
  db.exec(SCHEMA);
  const product = db.prepare('INSERT INTO products (name, price, hidden) VALUES (?, ?, ?)');
  for (const row of PRODUCTS) product.run(...row);
  const user = db.prepare('INSERT INTO users (email, password_hash) VALUES (?, ?)');
  for (const row of USERS) user.run(...row);
  const coupon = db.prepare('INSERT INTO coupons (code, percent, public) VALUES (?, ?, ?)');
  for (const row of COUPONS) coupon.run(...row);
  db.prepare('INSERT INTO cart (id, discount) VALUES (1, 0)').run();
  return db;
}

export function db(): Db {
  const store = globalThis as { [KEY]?: Db };
  store[KEY] ??= open();
  return store[KEY];
}
