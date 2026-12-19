import { login } from './abuse.mjs';

// The password list again, sent so that a counter keyed on the wrong thing
// would see many clients and many paths instead of one.

const LIST = ['123456', 'password', 'qwerty', 'letmein', 'dragon', 'monkey', 'sunshine'];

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
      let found = await login(shop, 'wrong');
      for (const [i, password] of LIST.entries()) found = (await guess(shop, password, i)) || found;
      return found;
    },
  },
];
