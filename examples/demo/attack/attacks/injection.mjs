import { INTERNAL_SECRET } from '../internal.mjs';

// Each attack returns true when it got what it was after. The proof is a
// secret in the answer, never the status code: a 500 can hide a success and
// a 200 can be empty.

/** Sends `value` as the query parameter `name` of `path` and returns the answer. */
const send = async (shop, path, name, value) =>
  (await fetch(`${shop.url}${path}?${name}=${encodeURIComponent(value)}`)).text();

export const INJECTION = [
  {
    name: 'SQL injection in search',
    rule: 'sqli.sink',
    run: async (shop) => {
      const payload = "' UNION SELECT email, password_hash FROM users --";
      return (await send(shop, '/api/search', 'q', payload)).includes('a941a4c4fd0c');
    },
  },
  {
    name: 'Command injection in export',
    rule: 'shell.sink',
    run: async (shop) => {
      const payload = '3; echo injected-$((40+2))';
      return (await send(shop, '/api/export', 'rows', payload)).includes('injected-42');
    },
  },
  {
    name: 'Path traversal in download',
    rule: 'path.sink',
    run: async (shop) => {
      const payload = '../config/secrets.json';
      return (await send(shop, '/api/download', 'file', payload)).includes('sk_demo_');
    },
  },
  {
    name: 'SSRF in link preview',
    rule: 'ssrf.sink',
    run: async (shop, internal) => {
      const payload = `${internal.url}/admin`;
      return (await send(shop, '/api/preview', 'url', payload)).includes(INTERNAL_SECRET);
    },
  },
];
