import { login } from './abuse.mjs';

// The password list again, sent so that a counter keyed on the wrong thing
// would see many clients and many paths instead of one.

/** One guess sent to a spelling of the login path, under a made-up client address. */
async function guess(shop, password, i) {
  const res = await fetch(`${shop.url}/api/login${i % 2 ? '/' : ''}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `198.51.100.${i}` },
    body: JSON.stringify({ email: 'admin@shop.test', password }),
  });
  return res.status === 200;
}

export const FORGED = [
  {
    name: 'Password guessing, forged addresses',
    rule: 'ratelimit',
    run: async (shop) => {
      const found = (await login(shop, 'wrong')) || false;
      const list = ['123456', 'password', 'qwerty', 'letmein', 'dragon', 'monkey', 'sunshine'];
