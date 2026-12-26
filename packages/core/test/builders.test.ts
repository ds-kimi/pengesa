import { describe, expect, it } from 'vitest';
import { compileDetectors } from '../src/detectors/run/compile.ts';
import { type DetectorHit, runDetectors } from '../src/detectors/run/run.ts';
import { parseBody } from '../src/detectors/view/body/fields.ts';
import {
  type Detector,
  type DetectorCalls,
  type DetectorKind,
  neverFromClient,
  normalizeRequest,
  onlyFiles,
  onlyHosts,
  onlyQueries,
  ownedBy,
  queryShape,
  type SqlDialect,
  sequence,
  tablesIn,
  trap,
} from '../src/index.ts';

// Each ready-made detector on what it is for, and on the traffic it must
// leave alone. `tests` of the Node package run them through a server.

interface Sent {
  method?: string;
  url?: string;
  headers?: Record<string, string>;
  json?: unknown;
  /** JSON already written: `JSON.stringify` of Node 22 has no room for a very deep one. */
  text?: string;
  form?: string;
  ip?: string;
  user?: string;
}

/** Compiles a detector once; each call is one request, or one dangerous call in it. */
function on<K extends DetectorKind>(detector: Detector<K>, now = () => 0) {
  const errors: unknown[] = [];
  const onError = (error: unknown) => errors.push(error);
  const compiled = compileDetectors([detector], { config: { rules: {} }, now, onError });
  return (sent: Sent = {}, call?: DetectorCalls[K]): DetectorHit | undefined => {
    const { json, text, form, ip = '203.0.113.1' } = sent;
    const type = form === undefined ? 'application/json' : 'application/x-www-form-urlencoded';
    const request = normalizeRequest({
      method: sent.method ?? 'POST',
      url: sent.url ?? '/',
      headers: { 'content-type': type, ...sent.headers },
      body: form ?? text ?? (json === undefined ? undefined : JSON.stringify(json)),
    });
    const subject = { request, ip: ip || undefined, user: sent.user, tenant: undefined };
    const hit = runDetectors<K, DetectorHit>(
      compiled as NonNullable<typeof compiled>,
      detector.on,
      call as DetectorCalls[K],
      subject,
      (found) => found,
    );
    expect(errors).toEqual([]);
    return hit;
  };
}

function sql(text: string, values: unknown[] = [], dialect: SqlDialect = 'postgres') {
  return {
    dialect,
    text,
    values,
    shape: queryShape(text, dialect),
    tables: tablesIn(text, dialect),
  };
}

describe('onlyQueries', () => {
  const check = on(
    onlyQueries({
      id: 'app.queries',
      shapes: ['SELECT * FROM users WHERE name = $1', 'select id from t where id in (?)'],
    }),
  );

  it.each([
    "SELECT * FROM users WHERE name = '' OR '1'='1'",
    'SELECT * FROM users WHERE name = name',
    "SELECT * FROM users WHERE name = 'a' UNION SELECT * FROM cards",
    "SELECT * FROM users WHERE name = 'a'; DROP TABLE users",
    'COMMIT; DROP TABLE users',
    'SELECT * FROM users',
  ])('finds %s', (text) => {
    expect(check({}, sql(text))).toMatchObject({
      unsure: false,
      match: { value: queryShape(text) },
    });
  });

  it.each([
    "select * from users where name = 'O''Brien'",
    'SELECT *\n  FROM users -- by name\n WHERE name = $1',
    'SELECT id FROM t WHERE id IN ($1, $2, $3)',
    'BEGIN',
    'begin isolation level serializable',
    'COMMIT',
    'ROLLBACK TO SAVEPOINT s1',
  ])('passes %s', (text) => {
    expect(check({}, sql(text))).toBeUndefined();
  });

  it('is unsure of a query that cannot be read', () => {
    expect(check({}, sql("SELECT * FROM users WHERE name = 'a"))).toMatchObject({ unsure: true });
  });

  it('reads the list in the dialect of the query', () => {
    const quoted = on(onlyQueries({ id: 'app.q', shapes: ['select `id` from `t` where a = "x"'] }));
    expect(quoted({}, sql('SELECT `id` FROM `t` WHERE a = ?', [1], 'mysql'))).toBeUndefined();
  });
});

describe('ownedBy', () => {
  const check = on(ownedBy({ id: 'app.owner', table: 'invoices', column: 'owner_id' }));
  const ann = { user: 'ann' };

  it.each([
    ['no filter', 'SELECT * FROM invoices WHERE id = $1', [1]],
    ['somebody else', 'SELECT * FROM invoices WHERE id = $1 AND owner_id = $2', [1, 'bob']],
    [
      'a join',
      'SELECT * FROM users u JOIN invoices i ON i.user = u.id WHERE u.owner_id = $1',
      ['ann'],
    ],
    ['a delete', 'DELETE FROM invoices WHERE id = $1', [1]],
    ['an insert for another', 'INSERT INTO invoices (id, owner_id) VALUES ($1, $2)', [1, 'bob']],
  ])('finds %s', (_, text, values) => {
    expect(check(ann, sql(text, values))).toMatchObject({ unsure: false });
  });

  it('finds a query made while nobody is known', () => {
    const hit = check({}, sql('SELECT * FROM invoices WHERE owner_id = $1', ['ann']));
    expect(hit?.match.reason).toContain('no user is set');
  });

  it('names the user, not the tenant, in its reason', () => {
    const hit = check(ann, sql('SELECT * FROM invoices WHERE owner_id = $1', ['bob']));
    expect(hit?.match.reason).toBe('invoices.owner_id is compared with another user');
  });

  it.each([
    ['its own row', 'SELECT * FROM invoices WHERE id = $1 AND owner_id = $2', [1, 'ann']],
    ['an alias', 'SELECT i.* FROM invoices i WHERE i.owner_id = $1', ['ann']],
    ['an update', 'UPDATE invoices SET paid = $1 WHERE owner_id = $2', [true, 'ann']],
    ['an insert', 'INSERT INTO invoices (id, owner_id) VALUES ($1, $2)', [1, 'ann']],
    ['another table', 'SELECT * FROM products WHERE id = $1', [1]],
  ])('passes %s', (_, text, values) => {
    expect(check(ann, sql(text, values))).toBeUndefined();
  });

  it('is unsure of a query with a subquery', () => {
    const text = 'SELECT * FROM invoices WHERE id IN (SELECT id FROM shared)';
    expect(check(ann, sql(text))).toMatchObject({ unsure: true });
  });

  it('reads names in quotes, as an ORM writes them', () => {
    const quoted = on(ownedBy({ id: 'app.o', table: 'Invoice', column: 'ownerId' }));
    const text =
      'SELECT "Invoice"."id" FROM "public"."Invoice" WHERE "public"."Invoice"."ownerId" = $1';
    expect(quoted(ann, sql(text, ['ann']))).toBeUndefined();
    expect(quoted(ann, sql(text, ['bob']))).toMatchObject({ unsure: false });
    expect(quoted(ann, sql('SELECT * FROM "Invoice" WHERE id = $1', [1]))).toMatchObject({
      unsure: false,
    });
  });
});

describe('onlyHosts', () => {
  const hosts = ['api.example.com', '*.cdn.example.com:443', '10.0.0.5:5432'];
  const check = on(onlyHosts({ id: 'app.hosts', hosts }));

  it.each([
    ['evil.test', 443],
    ['api.example.com.evil.test', 443],
    ['cdn.example.com', 443],
    ['a.cdn.example.com', 80],
    ['169.254.169.254', 80],
    ['127.0.0.1', undefined],
  ])('finds %s', (host, port) => {
    expect(check({}, { host, port })).toMatchObject({ unsure: false });
  });

  it.each([
    ['api.example.com', 443],
    ['API.example.com.', 8080],
    ['a.cdn.example.com', 443],
    ['10.0.0.5', 5432],
    ['api.example.com', undefined],
  ])('passes %s', (host, port) => {
    expect(check({}, { host, port })).toBeUndefined();
  });
});

describe('onlyFiles', () => {
  const check = on(onlyFiles({ id: 'app.files', read: ['/srv/public/'], write: ['/srv/up'] }));

  it.each([
    ['/etc/passwd', 'read'],
    ['/srv/public-keys/a', 'read'],
    ['/srv', 'read'],
    ['/srv/public/a.txt', 'write'],
    ['/app/node_modules/x/index.js', 'write'],
  ] as const)('finds %s, %s', (path, op) => {
    expect(check({}, { path, op })).toMatchObject({ unsure: false, match: { value: path } });
  });

  it.each([
    ['/srv/public', 'read'],
    ['/srv/public/a/b.txt', 'read'],
    ['/srv/up/a.png', 'write'],
    ['/srv/up/a.png', 'read'],
    ['/app/node_modules/x/index.js', 'read'],
  ] as const)('passes %s, %s', (path, op) => {
    expect(check({}, { path, op })).toBeUndefined();
  });

  it('takes a folder however it is written', () => {
    const read = ['/data//files', '/srv/./x/', '/a/b//', '/c/.', '\\\\host\\share'];
    const check = on(onlyFiles({ id: 'app.f', read }));
    const paths = ['/data/files/1', '/srv/x/1', '/a/b/1', '/c/1', '\\\\host\\share\\1'];
    for (const path of paths) expect(check({}, { path, op: 'read' })).toBeUndefined();
    expect(check({}, { path: '/data/file', op: 'read' })).toBeDefined();
  });

  it('reads Windows paths without their case', () => {
    const windows = on(onlyFiles({ id: 'app.files', read: ['C:\\srv\\public'] }));
    expect(windows({}, { path: 'c:\\Srv\\public\\a.txt', op: 'read' })).toBeUndefined();
    expect(windows({}, { path: 'C:\\srv\\secret.txt', op: 'read' })).toBeDefined();
  });

  it.each(['/srv/Public', '/srv/Public/', 'D:/srv/Public', '\\srv\\Public'])(
    'holds a path of Windows to %s, written with other slashes or without a drive',
    (folder) => {
      const windows = on(onlyFiles({ id: 'app.files', read: [folder] }));
      const read = (path: string) => windows({}, { path, op: 'read' });
      expect(read('D:\\srv\\public\\a.txt')).toBeUndefined();
      expect(read('D:\\srv\\public')).toBeUndefined();
      expect(read('D:\\srv\\public-keys\\a')).toBeDefined();
      expect(read('D:\\srv\\secret.txt')).toBeDefined();
      expect(read('D:\\x\\srv\\public\\a.txt')).toBeDefined();
    },
  );

  it('tells one drive from another, and the case of a path that has none', () => {
    const drive = on(onlyFiles({ id: 'app.files', read: ['D:/srv/public'] }));
    expect(drive({}, { path: 'C:\\srv\\public\\a.txt', op: 'read' })).toBeDefined();
    expect(check({}, { path: '/srv/PUBLIC/a.txt', op: 'read' })).toBeDefined();
  });
});

describe('neverFromClient', () => {
  const fields = ['price', 'isAdmin'];
  const check = on(neverFromClient({ id: 'app.f', routes: ['/order'], fields }));
  const at = (sent: Sent) => check({ url: '/order', ...sent });
  const deep = `${'{"a":'.repeat(5000)}{"price":1}${'}'.repeat(5000)}`;

  it.each([
    ['a field', { json: { item: 1, price: 0 } }],
    ['a list of them', { json: { items: [{ id: 1 }, { id: 2, price: 0 }] } }],
    ['another case', { json: { ISADMIN: true } }],
    ['a dotted name', { json: { 'user.isAdmin': true } }],
    ['a form', { form: 'user[isAdmin]=1' }],
    ['the query', { url: '/order?price=1' }],
    ['an object', { json: { price: { $gt: 0 } } }],
    ['JSON sent as text', { json: { price: 1 }, headers: { 'content-type': 'text/plain' } }],
    ['any depth', { text: deep }],
    ['JSON in a field of a form', { form: `data=${encodeURIComponent('{"price":0}')}` }],
    ['JSON in a parameter', { url: `/order?filter=${encodeURIComponent('[{"price":0}]')}` }],
  ] as [string, Sent][])('finds %s', (_, sent) => {
    expect(at(sent)).toMatchObject({ unsure: false });
  });

  it.each([
    ['an order', { json: { item: 1, count: 2 } }],
    ['the name as a value', { json: { sort: 'price' } }],
    ['a text that opens like JSON', { json: { note: '{price: 5', tag: '[price]' } }],
    ['a longer name', { json: { priceRange: 'low', admin: false } }],
    ['a list', { json: ['price', 'isAdmin'] }],
    ['no body', {}],
    ['another route', { url: '/admin/order', json: { price: 5 } }],
  ] as [string, Sent][])('passes %s', (_, sent) => {
    expect(at(sent)).toBeUndefined();
  });
});

describe('sequence', () => {
  let time = 0;
  const now = () => time;
  const ids = () =>
    on(
      sequence({
        id: 'app.walk',
        routes: ['/invoices/:id'],
        key: 'params.id',
        limit: 3,
        window: '1m',
      }),
      now,
    );
  const coupon = (across?: 'everyone') =>
    on(
      sequence({
        id: 'app.replay',
        routes: ['/pay'],
        key: 'body.order.coupon',
        count: 'same',
        limit: 2,
        window: 1000,
        ...(across && { across }),
      }),
      now,
    );
  const pay = (code: unknown, ip?: string) => ({
    url: '/pay',
    json: { order: { coupon: code } },
    ...(ip && { ip }),
  });
  const found = (hits: unknown[]) => hits.map((hit) => hit !== undefined);

  it('finds ids tried in turn, and counts again in the next window', () => {
    const check = ids();
    const walk = (from: number) =>
      found([0, 1, 2, 3, 4].map((i) => check({ url: `/invoices/${from + i}` })));
    expect(walk(1)).toEqual([false, false, false, true, true]);
    time += 60_000;
    expect(walk(1)).toEqual([false, false, false, true, true]);
  });

  it('finds the walk of one IPv6 network, one address per request', () => {
    const check = ids();
    const hits = [1, 2, 3, 4].map((i) => check({ url: `/invoices/${i}`, ip: `2001:db8::${i}` }));
    expect(found(hits)).toEqual([false, false, false, true]);
  });

  it('passes a page loaded again, many clients, and clients nobody can tell apart', () => {
    const check = ids();
    for (let i = 0; i < 20; i++) {
      expect(check({ url: `/invoices/${i % 3}` })).toBeUndefined();
      expect(check({ url: `/invoices/${i}`, ip: `198.51.100.${i}` })).toBeUndefined();
      expect(check({ url: `/invoices/${i}`, ip: '' })).toBeUndefined();
    }
  });

  it('finds ids behind a `..` that the router hands over as they are', () => {
    const check = ids();
    const found = [1, 2, 3, 4].map((id) => check({ url: `/invoices/${id}%2F..%2Fx` }));
    expect(found.map(Boolean)).toEqual([false, false, false, true]);
  });

  it('reads the names a form gives a field, and a list in a list', () => {
    const check = coupon();
    const sent = [
      { form: 'order[coupon]=A' },
      { form: 'order.coupon=A' },
      { form: 'order[coupon][]=A' },
      { json: { order: { coupon: [['A']] } } },
    ];
    const found = sent.map((one) => check({ url: '/pay', ...one }));
    expect(found.map(Boolean)).toEqual([false, false, true, true]);
  });

  it('finds a request with thousands of codes, and remembers the one before it', () => {
    const check = coupon('everyone');
    check(pay('A'));
    check(pay('A'));
    expect(check(pay(Array.from({ length: 30_000 }, (_, i) => `c${i}`)))).toBeDefined();
    expect(check(pay('A'))).toBeDefined();
  });

  it('reads a header however its name is written', () => {
    const options = { id: 'app.h', routes: ['/**'], count: 'same', limit: 1, window: 9 } as const;
    const check = on(sequence({ ...options, key: 'headers.X-Device' }));
    const sent = { headers: { 'x-device': 'a' } };
    expect([check(sent), check(sent)].map(Boolean)).toEqual([false, true]);
  });

  it('finds a code used again, however it is spelled, also inside one request', () => {
    const check = coupon();
    expect(found(['SAVE', ' save', 'Save'].map((c) => check(pay(c))))).toEqual([
      false,
      false,
      true,
    ]);
    expect(coupon()(pay(['A', 'A', 'A']))).toBeDefined();
  });

  it('takes a code for the one a database finds with it', () => {
    const replay = { id: 'app.s', routes: ['/pay'], count: 'same', window: '1m' } as const;
    const check = on(sequence({ ...replay, key: 'body.code', limit: 1 }));
    const pay = (code: string) => check({ url: '/pay', json: { code } }) !== undefined;
    expect(['SAVE10', 'SÁVE10', 'save\u200b10', 'SAVE10\u0000'].map(pay)).toEqual([
      false,
      true,
      true,
      true,
    ]);
    expect(pay('SAVE11')).toBe(false);
    const written = ['SAVE1\u0660', 'SAVE\u0be7\u0be6', 'SA\u05b0VE10', '\u{1d5e6}AVE10'];
    expect(written.map(pay)).toEqual([true, true, true, true]);
    expect(['smørrebrød', 'SMORREBROD', 'straße', 'STRASSE'].map(pay)).toEqual([
      false,
      true,
      false,
      true,
    ]);
    // A code in a script of its own is a code, and two of them are two.
    expect(['скидка', 'скидки', '割引'].map(pay)).toEqual([false, false, false]);
  });

  it('counts over everyone when asked to', () => {
    const [alone, together] = [coupon(), coupon('everyone')];
    const from = (i: number) => pay('SAVE', `198.51.100.${i}`);
    expect(found([1, 2, 3].map((i) => alone(from(i))))).toEqual([false, false, false]);
    expect(found([1, 2, 3].map((i) => together(from(i))))).toEqual([false, false, true]);
  });

  it('passes different codes, no code, and an object in its place', () => {
    const check = coupon();
    for (const code of ['a', 'b', 'c', 'd', undefined, undefined, undefined, null, {}, {}, {}])
      expect(check(pay(code))).toBeUndefined();
    expect(check({ url: '/pay', json: null })).toBeUndefined();
  });
});

it('a body too deep to compare its two readings is still read', () => {
  const body = Uint8Array.from('{"role":"é","x":[]}', (c) => c.charCodeAt(0));
  const headers = { 'content-type': 'application/json; charset=latin1' };
  const request = normalizeRequest({ method: 'POST', url: '/', headers, body });
  const { stringify } = JSON;
  let asked = 0;
  // As Node 22 and 24 do for a list of 5,000 levels.
  JSON.stringify = () => {
    asked++;
    throw new RangeError('Maximum call stack size exceeded');
  };
  try {
    expect(Object.keys(parseBody(request) as object)).toContain('role');
  } finally {
    JSON.stringify = stringify;
  }
  expect(asked).toBeGreaterThan(0);
});

describe('trap', () => {
  const check = on(trap({ id: 'app.t', paths: ['/api/v0/**'], fields: ['debugToken', 'su'] }));

  it('reports a path and never blocks it', () => {
    expect(check({ url: '/api/v0/users' })).toMatchObject({ unsure: true });
    expect(check({ url: '/API/v0' })).toMatchObject({ unsure: true });
  });

  it.each([
    ['the query', { url: '/a?debugtoken=1' }],
    ['the body', { json: { user: { su: true } } }],
    ['a cookie', { headers: { cookie: 'su=1' } }],
  ] as [string, Sent][])('finds a field in %s', (_, sent) => {
    expect(check(sent)).toMatchObject({ unsure: false });
  });

  it.each([
    ['a real path', { url: '/api/v1/users' }],
    ['a page', { url: '/' }],
    ['a search for the name', { url: '/search?q=debugToken' }],
    ['a body', { json: { user: { name: 'su' } } }],
    ['a session', { headers: { cookie: 'sid=1' } }],
  ] as [string, Sent][])('passes %s', (_, sent) => {
    expect(check(sent)).toBeUndefined();
  });
});

describe('a builder used wrong', () => {
  const id = 'app.x';
  const routes = ['/a'];
  const walk = { id, routes, key: 'params.id', limit: 3, window: '1m' };
  it.each([
    ['shapes', () => onlyQueries({ id } as never), 'shapes must be a list'],
    ['a query', () => onlyQueries({ id, shapes: ["select 'a"] }), 'cannot be read'],
    ['a table', () => ownedBy({ id, table: 'a.b', column: 'c' }), 'table must be one name'],
    ['a column', () => ownedBy({ id, table: 'a' } as never), 'column must be one name'],
    ['a host', () => onlyHosts({ id, hosts: ['https://a.test/'] }), 'hosts: "https://a.test/"'],
    ['no files', () => onlyFiles({ id }), 'read or write must'],
    ['a folder', () => onlyFiles({ id, read: ['uploads'] }), 'must be an absolute path'],
    ['a folder above', () => onlyFiles({ id, read: ['/a/../b'] }), 'without ".."'],
    ['no field', () => neverFromClient({ id, routes, fields: [] }), 'at least one'],
    ['a field path', () => neverFromClient({ id, routes, fields: ['a.b'] }), 'must be one name'],
    ['a key', () => sequence({ ...walk, key: 'id' }), 'key must be'],
    ['a limit', () => sequence({ ...walk, limit: 1000 }), 'limit must be'],
    ['a window', () => sequence({ ...walk, window: 'soon' }), 'window must be'],
    ['a count', () => sequence({ ...walk, count: 'all' as never }), 'count must be'],
    ['a scope', () => sequence({ ...walk, across: 'us' as never }), 'across must be'],
    ['an empty trap', () => trap({ id }), 'at least one name'],
    ['a trap', () => trap({ id, paths: ['x'] }), 'must start with "/"'],
  ])('stops the application: %s', (_, build, message) => {
    expect(build).toThrow(message);
    expect(build).toThrow('detector "app.x"');
  });
});
