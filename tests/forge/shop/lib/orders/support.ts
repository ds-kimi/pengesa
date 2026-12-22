import { db } from '../db/client';

export function customerFile(id: number) {
  const customer = db()
    .prepare("SELECT id, email, name, phone FROM users WHERE id = ? AND role = 'customer'")
    .get(id);
  const orders = db()
    .prepare('SELECT id, total_cents, status FROM orders WHERE user_id = ?')
    .all(id);
  const invoices = db().prepare('SELECT id, total_cents FROM invoices WHERE user_id = ?').all(id);
  return customer ? { customer, orders, invoices } : undefined;
}

export function salesByCustomer() {
  return db()
    .prepare(
      `SELECT u.email, count(*) AS orders, sum(o.total_cents) AS total_cents
       FROM orders o JOIN users u ON u.id = o.user_id GROUP BY u.id ORDER BY total_cents DESC`,
    )
    .all();
}
