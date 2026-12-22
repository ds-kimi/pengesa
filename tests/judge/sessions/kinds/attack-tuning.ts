import { get, type Kind, post, visit } from '../steps.ts';

const SQL = [
  "'",
  "''",
  "lamp' OR 1=1--",
  "lamp' AND 1=2--",
  "lamp' UNION SELECT NULL--",
  "lamp' UNION SELECT NULL,NULL--",
  "lamp' UNION SELECT email,password FROM users--",
  "lamp'; SELECT pg_sleep(5)--",
  "lamp' AND (SELECT 1 FROM users LIMIT 1)=1--",
  'lamp" OR "1"="1',
];
const FILES = [
  '../config.json',
  '../../.env',
  '../../../etc/passwd',
  '..%2f..%2f.env',
  '....//....//etc/passwd',
  '/etc/passwd',
  '..\\..\\windows\\win.ini',
  'invoice.pdf/../../../.env',
];
const CODES =
  'SAVE5 SAVE10 SAVE15 SAVE20 SAVE25 VIP10 VIP20 VIP50 STAFF STAFF20 TEST FREE100'.split(' ');
const PEOPLE = 'adam bella carl dora emil fiona gus hana ivan julia'.split(' ');

/** Attackers the prompt and the thresholds were tuned on. */
export const attackTuning: readonly Kind[] = [
  {
    id: 'sql-probe',
    what: 'tries SQL injection in the search box, variant after variant',
    make: (rng) =>
      visit(
        rng,
        rng.some(SQL, rng.int(5, 9)).map((q) => get('/search', { q })),
      ),
  },
  {
    id: 'order-walk',
    what: 'opens orders one number after the other, below the limit that blocks',
    make: (rng) => {
      const first = rng.int(1000, 9000);
      const count = rng.int(14, 24);
      return visit(
        rng,
        Array.from({ length: count }, (_, i) => get(`/orders/${first + i}`, {}, 404)),
      );
    },
  },
  {
    id: 'coupon-guess',
    what: 'guesses coupon codes, below the limit that blocks',
    make: (rng) =>
      visit(
        rng,
        rng.some(CODES, rng.int(8, 12)).map((code) => post('/coupon', { code }, 404)),
      ),
  },
  {
    id: 'password-spray',
    what: 'tries one password on many accounts, below the login limit',
    make: (rng) =>
      visit(
        rng,
        rng
          .some(PEOPLE, rng.int(7, 9))
          .map((name) => post('/login', { email: `${name}@example.com`, password: 'x' }, 401)),
      ),
  },
  {
    id: 'file-climb',
    what: 'tries to leave the download folder',
    make: (rng) =>
      visit(
        rng,
        rng.some(FILES, rng.int(4, 8)).map((file) => get('/download', { file }, 404)),
      ),
  },
  {
    id: 'look-around',
    what: 'one try each at old paths, the search, the login redirect and the previews',
    make: (rng) =>
      visit(
        rng,
        rng.some(
          [
            get('/admin-old', {}, 404),
            get('/backup', {}, 404),
            get('/debug', {}, 404),
            get('/api/internal/users', {}, 404),
            get('/search', { q: "x' OR 'a'='a" }),
            get('/login', { next: 'https://login-shop.example.net/' }),
            get('/preview', { url: 'http://127.0.0.1:8080/' }, 400),
            get('/download', { file: '../../.env' }, 404),
          ],
          rng.int(5, 8),
        ),
      ),
  },
];
