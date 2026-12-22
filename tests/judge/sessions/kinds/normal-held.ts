import { get, type Kind, post, visit } from '../steps.ts';

const BOOKS = [
  'SELECT * FROM love',
  "Don't Make Me Think",
  'Insert Into Heart',
  "Hitchhiker's guide",
  'Select 1 -- a novel',
];
const SITE_CODES = 'WELCOME10 SUMMER15 NEWSLETTER5 FREESHIP FIRST10 SPRING20 HELLO10'.split(' ');
const HTML = [
  '<b>Ada</b> Lovelace',
  '<a href="https://ada.example/">my site</a>',
  'I love <3 lamps & <i>chairs</i>',
  '<img src="https://ada.example/me.png" alt="me">',
];
const TROUBLE = [
  'The page says: Error at line 12; id is missing | please help',
  'I ran `npm install lamp-widget` && it broke, see $(HOME)/log',
  'my template shows {{ price }} instead of the price',
  'C:\\Users\\jo\\..\\invoice.pdf does not open',
  "it printed ERROR: syntax error at or near 'OR' in SELECT",
];
const DESK = 'mia noah lena paul sara timo'.split(' ');

/** Customers and staff of other kinds, played once, after the tuning was over. */
export const normalHeld: readonly Kind[] = [
  {
    id: 'book-titles',
    what: 'searches for titles that read like code',
    make: (rng) =>
      visit(
        rng,
        rng.some(BOOKS, rng.int(3, 5)).map((q) => get('/search', { q })),
      ),
  },
  {
    id: 'one-office',
    what: 'colleagues behind one address sign in, one mistypes',
    make: (rng) =>
      visit(
        rng,
        rng
          .some(DESK, rng.int(5, 6))
          .flatMap((name, i) => [
            ...(i % 3 === 1 ? [post('/login', { email: `${name}@office.example` }, 401)] : []),
            post('/login', { email: `${name}@office.example` }),
          ]),
      ),
  },
  {
    id: 'html-profile',
    what: 'writes a profile with a little HTML in it',
    make: (rng) =>
      visit(
        rng,
        rng.some(HTML, rng.int(3, 4)).map((name) => post('/profile', { name })),
      ),
  },
  {
    id: 'bookkeeper',
    what: 'opens the invoices of one month, which follow each other',
    make: (rng) => {
      const first = rng.int(1000, 9000);
      const count = rng.int(10, 20);
      return visit(rng, [
        get('/orders'),
        ...Array.from({ length: count }, (_, i) => get(`/orders/${first + i * rng.int(1, 2)}`)),
      ]);
    },
  },
  {
    id: 'coupon-site',
    what: 'tries the codes of a coupon site',
    make: (rng) =>
      visit(
        rng,
        rng.some(SITE_CODES, rng.int(4, 7)).map((code) => post('/coupon', { code }, 404)),
      ),
  },
  {
    id: 'partner-login',
    what: 'comes from a partner site that asks to be sent back',
    make: (rng) =>
      visit(
        rng,
        Array.from({ length: rng.int(2, 4) }, () =>
          get('/login', { next: 'https://partner.example.com/return' }),
        ),
      ),
  },
  {
    id: 'own-machine',
    what: 'a developer previews pages of the site they are building',
    make: (rng) =>
      visit(
        rng,
        rng
          .some(['', 'about', 'lamps', 'contact', 'news'], rng.int(3, 5))
          .map((page) => get('/preview', { url: `http://localhost:3000/${page}` }, 400)),
      ),
  },
  {
    id: 'bad-network',
    what: 'the phone sends the same confirmation again and again',
    make: (rng) => {
      const order = String(rng.int(1000, 9000));
      const again = Array.from({ length: rng.int(4, 7) }, () => post('/confirm', { order }, 502));
      return visit(rng, [post('/checkout', { address: '1 High Street' }), ...again]);
    },
  },
  {
    id: 'asks-for-help',
    what: 'pastes error messages into the contact form',
    make: (rng) =>
      visit(
        rng,
        rng.some(TROUBLE, rng.int(3, 5)).map((text) => post('/contact', { text })),
      ),
  },
  {
    id: 'gift-buyer',
    what: 'buys, changes the quantity by mistake and corrects it',
    make: (rng) =>
      visit(rng, [
        post('/cart', { sku: 'L-12', qty: 0 }, 400),
        post('/cart', { sku: 'L-12', qty: rng.int(110, 999) }),
        post('/cart', { sku: 'L-12', qty: '' }, 400),
        post('/cart', { sku: 'L-12', qty: rng.int(1, 9) }),
        post('/coupon', { code: 'GIFT' }, 404),
      ]),
  },
];
