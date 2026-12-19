// The shop's data. Each attack in `attack.mjs` goes after one of the
// secrets here, so a leaked marker in a response proves the attack worked.

export const SCHEMA = `
  CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT, price REAL, hidden INTEGER);
  CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, password_hash TEXT);
  CREATE TABLE coupons (code TEXT PRIMARY KEY, percent INTEGER, public INTEGER);
  CREATE TABLE cart (id INTEGER PRIMARY KEY, discount INTEGER);
`;

export const PRODUCTS: Array<[string, number, number]> = [
  ['Desk lamp', 39, 0],
  ['Wool blanket', 89, 0],
  ["Reader's chair", 249, 0],
  ['Ceramic mug', 14, 0],
  ['Prototype speaker (unreleased)', 499, 1],
];

// sha256 of "sunshine", one of the most common passwords there is.
export const USERS: Array<[string, string]> = [
  ['admin@shop.test', 'a941a4c4fd0c01cddef61b8be963bf4c1e2b0811c037ce3f1835fddf6ef6c223'],
  ['ana@shop.test', 'b6f0b1b1b0a9c2c1d2e1f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4'],
];

export const COUPONS: Array<[string, number, number]> = [
  ['WELCOME10', 10, 1],
  ['STAFF90', 90, 0],
];
