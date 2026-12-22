export const SCHEMA = `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY, email TEXT UNIQUE, name TEXT, phone TEXT, password TEXT,
    role TEXT DEFAULT 'customer', credit_cents INTEGER DEFAULT 0
  );
  CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id INTEGER);
  CREATE TABLE password_resets (token TEXT PRIMARY KEY, user_id INTEGER);
  CREATE TABLE products (
    id INTEGER PRIMARY KEY, name TEXT, price_cents INTEGER, manual TEXT, hidden INTEGER DEFAULT 0
  );
  CREATE TABLE orders (
    id INTEGER PRIMARY KEY, user_id INTEGER, total_cents INTEGER, status TEXT, city TEXT, postcode TEXT
  );
  CREATE TABLE order_items (
    order_id INTEGER, product_id INTEGER, quantity INTEGER, price_cents INTEGER
  );
  CREATE TABLE invoices (
    id INTEGER PRIMARY KEY, order_id INTEGER, user_id INTEGER, billed_to TEXT, total_cents INTEGER
  );
  CREATE TABLE coupons (code TEXT PRIMARY KEY, percent INTEGER, once INTEGER);
  CREATE TABLE coupon_uses (code TEXT, order_id INTEGER, user_id INTEGER);
  CREATE TABLE refunds (id INTEGER PRIMARY KEY, order_id INTEGER, amount_cents INTEGER, reason TEXT);
  CREATE TABLE reviews (id INTEGER PRIMARY KEY, product_id INTEGER, user_id INTEGER, body TEXT);
  CREATE TABLE alerts (id INTEGER PRIMARY KEY, user_id INTEGER, term TEXT, matches TEXT DEFAULT '[]');
`;
