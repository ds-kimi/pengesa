import { db } from '../db/client';

export interface Product {
  id: number;
  name: string;
  price_cents: number;
  manual: string | null;
}

export function searchProducts(text: string): Product[] {
  return db()
    .prepare(
      'SELECT id, name, price_cents, manual FROM products WHERE hidden = 0 AND name LIKE ? ORDER BY name',
    )
    .all(`%${text}%`) as Product[];
}

export function findProduct(id: number): Product | undefined {
  return db()
    .prepare('SELECT id, name, price_cents, manual FROM products WHERE id = ? AND hidden = 0')
    .get(id) as Product | undefined;
}

export function addReview(productId: number, userId: number, body: string): void {
  db()
    .prepare('INSERT INTO reviews (product_id, user_id, body) VALUES (?, ?, ?)')
    .run(productId, userId, body);
}
