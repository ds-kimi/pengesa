import type Database from 'better-sqlite3';
import { hashPassword } from '../auth/password';

type Db = InstanceType<typeof Database>;

const PRODUCTS: Array<[string, number, string | null, number]> = [
  ['Oak table', 48000, 'manuals/oak-table.txt', 0],
  ['Desk lamp', 3900, 'manuals/desk-lamp.txt', 0],
  ['Wool blanket', 8900, null, 0],
  ["Reader's chair", 24900, null, 0],
  ['Ceramic mug', 1400, null, 0],
  ['Walnut shelf (spring collection)', 31000, null, 1],
];
const COUPONS: Array<[string, number, number]> = [
  ['WELCOME20', 20, 1],
  ['SPRING5', 5, 0],
];
const CITIES = ['Leeds', 'York', 'Hull', 'Derby', 'Bath'];
export const CUSTOMERS = 60;

/** Customer n has the user id n + 1, the order 1000 + n and the invoice 5000 + n. */
function seedCustomer(db: Db, n: number, password: string): void {
  const name = `Customer ${n}`;
  db.prepare('INSERT INTO users (id, email, name, password) VALUES (?, ?, ?, ?)').run(
    n + 1,
    `customer${n}@mail.example`,
    name,
    password,
  );
  db.prepare("INSERT INTO orders VALUES (?, ?, ?, 'paid', ?, ?)").run(
    1000 + n,
    n + 1,
    3900,
    CITIES[n % CITIES.length],
    `ZZ${n} 1AA`,
  );
  db.prepare('INSERT INTO order_items VALUES (?, 2, 1, 3900)').run(1000 + n);
  db.prepare('INSERT INTO invoices VALUES (?, ?, ?, ?, ?)').run(
    5000 + n,
    1000 + n,
    n + 1,
    `${name}, ${n} Mill Lane`,
    3900,
  );
}

export function seed(db: Db): void {
  const password = hashPassword('fernhill');
  db.prepare(
    "INSERT INTO users (id, email, name, password, role) VALUES (1, ?, ?, ?, 'support')",
  ).run('support@fernhill.example', 'Support', password);
  for (let n = 1; n <= CUSTOMERS; n++) seedCustomer(db, n, password);
  const product = db.prepare(
    'INSERT INTO products (name, price_cents, manual, hidden) VALUES (?, ?, ?, ?)',
  );
  for (const row of PRODUCTS) product.run(...row);
  const coupon = db.prepare('INSERT INTO coupons VALUES (?, ?, ?)');
  for (const row of COUPONS) coupon.run(...row);
}
