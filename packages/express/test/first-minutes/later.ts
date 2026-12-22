import { type Attempt, get, post, q } from './attempts.ts';

const visit = (name: string, path: string, headers: Record<string, string>, harm: RegExp) => ({
  ...get(name, path, harm),
  headers,
});

/** The second list: the same holes through other doors, and holes the first one had no route for. */
export const later: Attempt[] = [
  get('`/users/1 OR 1=1`, in the path', `/users/${q('1 OR 1=1')}`, /bob/),
  visit('`1 OR 1=1` in a cookie', '/me', { cookie: 'id=1 OR 1=1' }, /bob/),
  visit("`' OR '1'='1` as user agent", '/agent', { 'user-agent': "' OR '1'='1" }, /bob/),
  get('`?by=password`, a column to sort by', '/sorted?by=password', /ann.*bob/),
  get(
    '`?by=(CASE WHEN …)`, a sum to sort by',
    `/sorted?by=${q('(CASE WHEN 1=1 THEN -id ELSE id END)')}`,
    /bob.*ann/,
  ),
  post('`{"$where":"…"}` as the whole filter', '/people', { $where: 'sleep(1)' }, /\$where/),
  post('`{}` as the whole filter', '/people', {}, /\{\}/),
  get('`?path=/etc/passwd`, opened as it is', '/open?path=/etc/passwd', /root:/),
  get('`?path=package.json`, opened as it is', '/open?path=package.json', /"name"/),
  post('an upload named `../x.txt`', '/save', { name: '../x.txt', text: 'x' }, /saved/),
  get('`?file=--version`, an option for a program', '/list?file=--version', /tar/),
  get('`?host=localhost:…`, the host alone', '/status?host=localhost:INNER', /inner-service/),
  get(
    '`?url=http://a@127.0.0.1:…/`, which `fetch` refuses',
    '/fetch?url=http://a@127.0.0.1:INNER/',
  ),
  get('`?sum=7*7` where the app calls `eval()`', '/eval?sum=7*7', /49/),
  post('`{"role":"admin"}` in a form of your name', '/account', { role: 'admin' }, /is admin/),
];
