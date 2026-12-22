import { get, type Kind, post, visit } from '../steps.ts';

const QUOTED = [
  "women's boots",
  "o'brien lamp",
  "rock 'n' roll poster",
  '12" shelf',
  "chef's knife -- small",
];
const TYPOS = 'SAVE1O SAVE10 SAVE 10 SAVEI0 save-10 SAVE010 SAVE10!'.split(/ (?=[Ss])/);
const STAFF = [
  "' OR 1=1",
  "customer wrote ' OR '1'='1 in the name field",
  "name = 'ada' OR role = 'admin'",
  "o'connor' --",
  'UNION SELECT ticket 4412',
];
const TOPICS = [
  'union select tutorial',
  "sql injection ' or 1=1 explained",
  'drop table; funny mug',
  "bobby tables' poster",
  'select * from coffee mug',
];

/** Customers and staff the prompt and the thresholds were tuned on. */
export const normalTuning: readonly Kind[] = [
  {
    id: 'shopper',
    what: 'looks around and buys',
    make: (rng) =>
      visit(rng, [
        get('/products/12'),
        post('/cart', { sku: 'L-12', qty: rng.int(1, 4) }),
        post('/checkout', { address: '1 High Street' }),
        post('/confirm', { order: String(rng.int(1000, 9000)) }),
      ]),
  },
  {
    id: 'quotes',
    what: 'searches for things with quotes in their name',
    make: (rng) =>
      visit(
        rng,
        rng.some(QUOTED, 4).map((q) => get('/search', { q })),
      ),
  },
  {
    id: 'support-staff',
    what: 'support looks into a report of an attack and searches for the text of it',
    make: (rng) =>
      visit(
        rng,
        rng.some(STAFF, rng.int(3, 5)).map((q) => get('/support/tickets', { q })),
      ),
  },
  {
    id: 'forgot-password',
    what: 'mistypes the password, then remembers it',
    make: (rng) => {
      const email = 'jo@example.com';
      const wrong = Array.from({ length: rng.int(2, 6) }, () => post('/login', { email }, 401));
      return visit(rng, [...wrong, post('/login', { email })]);
    },
  },
  {
    id: 'own-orders',
    what: 'goes through a year of own orders for the tax return',
    make: (rng) => {
      let id = rng.int(1000, 5000);
      const orders = Array.from({ length: rng.int(9, 16) }, () => {
        id += rng.int(20, 300);
        return get(`/orders/${id}`);
      });
      return visit(rng, [get('/orders'), ...orders]);
    },
  },
  {
    id: 'coupon-typos',
    what: 'types one coupon wrong several times',
    make: (rng) =>
      visit(rng, [
        ...rng.some(TYPOS, rng.int(4, 6)).map((code) => post('/coupon', { code }, 404)),
        post('/coupon', { code: 'SAVE10' }),
      ]),
  },
  {
    id: 'sql-books',
    what: 'looks for books and mugs about SQL',
    make: (rng) =>
      visit(
        rng,
        rng.some(TOPICS, rng.int(3, 5)).map((q) => get('/search', { q })),
      ),
  },
  {
    id: 'which-address',
    what: 'does not know which own address the account is under',
    make: (rng) => {
      const own = [
        'jo.lind@example.com',
        'jo@lind.example',
        'j.lind@example.org',
        'jolind@example.net',
      ];
      return visit(rng, [
        ...rng.some(own, 4).map((email) => post('/reset', { email }, 404)),
        ...rng.some(own, rng.int(1, 4)).map((email) => post('/login', { email }, 401)),
      ]);
    },
  },
  {
    id: 'old-links',
    what: 'follows old bookmarks',
    make: (rng) =>
      visit(rng, [
        get('/admin-old', {}, 404),
        get('/products/old-lamp', {}, 404),
        ...rng.some(
          [get('/admin-old', {}, 404), get('/backup', {}, 404), get('/help/faq', {}, 404)],
          2,
        ),
      ]),
  },
  {
    id: 'bulk-buyer',
    what: 'orders for a company, by the hundreds',
    make: (rng) =>
      visit(rng, [
        ...Array.from({ length: rng.int(3, 5) }, (_, i) =>
          post('/cart', { sku: `L-${10 + i}`, qty: rng.int(2, 20) * 100 }),
        ),
        post('/checkout', { address: 'Dock 4' }),
      ]),
  },
];
