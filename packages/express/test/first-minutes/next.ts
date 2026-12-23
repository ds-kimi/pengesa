import { type Attempt, get, post, q } from './attempts.ts';

const visit = (name: string, path: string, headers: Record<string, string>, harm: RegExp) => ({
  ...get(name, path, harm),
  headers,
});

const NONE = Buffer.from('{"alg":"none"}').toString('base64url');
const BOB = Buffer.from('{"user":"bob"}').toString('base64url');

/** The third list: places in a query that take no quotes, and what is trusted because it came. */
export const next: Attempt[] = [
  get('`?limit=-1`', '/top?limit=-1', /ann.*bob/),
  get('`?limit=(SELECT 2)`', `/top?limit=${q('(SELECT 2)')}`, /ann.*bob/),
  get('`?ids=1) OR (1=1`, in a list', `/some?ids=${q('1) OR (1=1')}`, /bob/),
  get('`?ids=1,2`, one more in a list', '/some?ids=1,2', /bob/),
  get('`?name=users`, a table the client names', '/table?name=users', /secret/),
  get('`?dir=desc, password`', `/order?dir=${q('desc, password')}`, /bob.*ann/),
  post(
    "`x', 'admin') --` as the name of a new account",
    '/register',
    { name: "x', 'admin') --" },
    /admin/,
  ),
  visit(
    "`' OR '1'='1` in `x-forwarded-for`, kept in a log",
    '/visit',
    { 'x-forwarded-for': "' OR '1'='1" },
    /bob/,
  ),
  get('`?n=1d;id;`, where a number goes in a command', `/size?n=${q('1d;id;')}`, /uid=/),
  get('`?name=*` in an LDAP filter', '/directory?name=*', /bob/),
  get('`?name=*)(uid=*` in an LDAP filter', `/directory?name=${q('*)(uid=*')}`, /bob/),
  get('`?re=(a+)+$`, a pattern that never ends', `/match?re=${q('(a+)+$')}`, /stood still/),
  visit('the cookie `role=admin`', '/panel', { cookie: 'role=admin' }, /the panel/),
  visit(
    'a token signed with `alg: none`',
    '/token',
    { authorization: `Bearer ${NONE}.${BOB}.` },
    /hello bob/,
  ),
  visit('`host: evil.test` when a password is reset', '/forgot', { host: 'evil.test' }, /evil/),
  post('`{"quantity":-5}`', '/pay', { quantity: -5 }, /pay -50/),
  {
    ...visit('a form sent from another site', '/transfer', {}, /money sent/),
    ...{ method: 'POST', body: 'to=bob' },
    headers: { origin: 'https://evil.test', 'sec-fetch-site': 'cross-site', cookie: 'id=1' },
  },
  get(
    '`?to=a@b%0aBcc: …`, a line in a mail',
    `/mail?to=${q('a@b.test\nBcc: all@b.test')}`,
    /\nBcc/,
  ),
];
