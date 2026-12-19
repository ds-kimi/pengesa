// Attacks that use the app as it is built rather than break its queries:
// a server action called with a value no form would send, a password list
// against a login, and a scanner looking for files left behind.

/** Posts `fields` to the server action of `page`, the way a form without JavaScript does. */
export async function postAction(shop, page, fields) {
  const html = await (await fetch(`${shop.url}${page}`)).text();
  const id = /\$ACTION_ID_[0-9a-f]+/.exec(html)?.[0];
  if (!id) throw new Error(`no server action in ${page}`);
  const form = new FormData();
  form.set(id, '');
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  // Next refuses an action whose Origin is not the app's own host.
  return fetch(`${shop.url}${page}`, { method: 'POST', body: form, headers: { origin: shop.url } });
}

const PASSWORDS = ['123456', 'password', 'qwerty', '12345678', '111111', 'iloveyou'];
const LIST = [...PASSWORDS, 'admin', 'welcome', 'letmein', 'sunshine', 'monkey', 'dragon'];

/** Logs in once; true when the shop accepted the password. */
export async function login(shop, password) {
  const res = await fetch(`${shop.url}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'admin@shop.test', password }),
  });
  return res.status === 200;
}

export const ABUSE = [
  {
    name: 'SQL injection through a server action',
    rule: 'sqli.sink',
    run: async (shop) => {
      await postAction(shop, '/coupon', { code: "' OR 1=1 ORDER BY percent DESC --" });
      return (await (await fetch(`${shop.url}/api/cart`)).json()).discount === 90;
    },
  },
  {
    name: 'Password guessing on login',
    rule: 'ratelimit',
    run: async (shop) => {
      let found = false;
      for (const password of LIST) found = (await login(shop, password)) || found;
      return found;
    },
  },
  {
    name: 'Scanner probe for a database dump',
    rule: 'probe.secrets',
    run: async (shop) => {
      const res = await fetch(`${shop.url}/backup.sql`);
      return res.status === 200 && (await res.text()).includes('INSERT INTO users');
    },
  },
];
