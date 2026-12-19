import { createHash } from 'node:crypto';
import { db } from './db';

export interface Product {
  name: string;
  price: number;
}

/** Vulnerable on purpose: the search text is pasted into the SQL. */
export function searchProducts(text: string): Product[] {
  const sql = `SELECT name, price FROM products WHERE hidden = 0 AND name LIKE '%${text}%'`;
  return db().prepare(sql).all() as Product[];
}

/**
 * Vulnerable on purpose: the code is pasted into the SQL, so a crafted code
 * can pick a coupon that is not public.
 */
export function applyCoupon(code: string): number {
  const sql = `SELECT percent FROM coupons WHERE code = '${code}' AND public = 1`;
  const found = db().prepare(sql).get() as { percent: number } | undefined;
  if (found) db().prepare('UPDATE cart SET discount = ? WHERE id = 1').run(found.percent);
  return found?.percent ?? 0;
}

export function cartDiscount(): number {
  return (db().prepare('SELECT discount FROM cart WHERE id = 1').get() as { discount: number })
    .discount;
}

/** Parameterised: the login itself is not the hole, the missing rate limit is. */
export function passwordMatches(email: string, password: string): boolean {
  const hash = createHash('sha256').update(password).digest('hex');
  const row = db().prepare('SELECT 1 FROM users WHERE email = ? AND password_hash = ?');
  return row.get(email, hash) !== undefined;
}
