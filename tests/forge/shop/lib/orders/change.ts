import { db } from '../db/client';
import type { Order } from './read';

/** Takes the coupon off the order's total. Returns the new total, or undefined for an unknown code. */
export function applyCoupon(order: Order, code: string): number | undefined {
  const coupon = db().prepare('SELECT percent FROM coupons WHERE code = ?').get(code) as
    | { percent: number }
    | undefined;
  if (!coupon) return undefined;
  const total = Math.round((order.total_cents * (100 - coupon.percent)) / 100);
  db().prepare('UPDATE orders SET total_cents = ? WHERE id = ?').run(total, order.id);
  db()
    .prepare('INSERT INTO coupon_uses (code, order_id, user_id) VALUES (?, ?, ?)')
    .run(code, order.id, order.user_id);
  return total;
}

/** Pays an amount back as store credit. */
export function refundOrder(order: Order, amount: number, reason: string): void {
  db()
    .prepare('INSERT INTO refunds (order_id, amount_cents, reason) VALUES (?, ?, ?)')
    .run(order.id, amount, reason);
  db()
    .prepare('UPDATE users SET credit_cents = credit_cents + ? WHERE id = ?')
    .run(amount, order.user_id);
}
