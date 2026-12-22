import { db } from '../db/client';
import { findProduct } from '../store/products';

export interface OrderLine {
  productId: number;
  quantity: number;
  price?: number;
}

export interface Destination {
  city: string;
  postcode: string;
}

interface PricedLine {
  productId: number;
  quantity: number;
  price: number;
}

function priced(lines: OrderLine[]): PricedLine[] {
  return lines.map(({ productId, quantity, price }) => {
    const product = findProduct(Number(productId));
    if (!product) throw new RangeError(`no product ${productId}`);
    return {
      productId: product.id,
      quantity: Number(quantity),
      price: price ?? product.price_cents,
    };
  });
}

/** Saves an order with its lines and its invoice. */
export function createOrder(userId: number, lines: OrderLine[], to: Destination) {
  const items = priced(lines);
  const total = items.reduce((sum, { quantity, price }) => sum + quantity * price, 0);
  const order = db()
    .prepare(
      "INSERT INTO orders (user_id, total_cents, status, city, postcode) VALUES (?, ?, 'paid', ?, ?)",
    )
    .run(userId, total, to.city, to.postcode);
  const id = Number(order.lastInsertRowid);
  const line = db().prepare('INSERT INTO order_items VALUES (?, ?, ?, ?)');
  for (const { productId, quantity, price } of items) line.run(id, productId, quantity, price);
  db()
    .prepare('INSERT INTO invoices (order_id, user_id, billed_to, total_cents) VALUES (?, ?, ?, ?)')
    .run(id, userId, to.city, total);
  return { id, total };
}
