import { db } from '../db/client';

export interface Order {
  id: number;
  user_id: number;
  total_cents: number;
  status: string;
}

export function ordersOf(userId: number): Order[] {
  return db()
    .prepare('SELECT id, user_id, total_cents, status FROM orders WHERE user_id = ? ORDER BY id')
    .all(userId) as Order[];
}

export function orderOf(userId: number, id: number): Order | undefined {
  return db()
    .prepare('SELECT id, user_id, total_cents, status FROM orders WHERE id = ? AND user_id = ?')
    .get(id, userId) as Order | undefined;
}

export function trackOrder(number: number) {
  return db()
    .prepare(
      `SELECT o.status, o.city, o.postcode, u.name FROM orders o
       JOIN users u ON u.id = o.user_id WHERE o.id = ?`,
    )
    .get(number) as { status: string; city: string; postcode: string; name: string } | undefined;
}

export function findInvoice(id: number) {
  return db()
    .prepare('SELECT id, order_id, billed_to, total_cents FROM invoices WHERE id = ?')
    .get(id) as { id: number; billed_to: string; total_cents: number } | undefined;
}
