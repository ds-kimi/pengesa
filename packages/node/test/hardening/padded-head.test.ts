import { afterAll, beforeAll, expect, it } from 'vitest';
import { param, startApp, type TestApp } from '../support/app.ts';
import { ATTACK, BLOCK, type Users, users } from './support.ts';

// Fields are free to add: a URL of 4 kB held enough of them for the last
// value not to be looked for, and the query ran in block mode.

let app: TestApp;
let db: Users;

beforeAll(async () => {
  db = users();
  app = await startApp(BLOCK, {
    '/query': (req, res) => {
      db.attempt(new URL(req.url ?? '', 'http://a').searchParams.get('q') ?? '');
      res.end();
    },
    '/cookie': (req, res) => {
      db.attempt(decodeURIComponent(/; q=(.*)$/.exec(req.headers.cookie ?? '')?.[1] ?? ''));
      res.end();
    },
  });
});
afterAll(() => app.server.close());

const payload = encodeURIComponent(ATTACK);
const same = 'a=1&'.repeat(3_900);
const different = Array.from({ length: 2_500 }, (_, i) => `=${i.toString(36)}&`).join('');

it.each([
  ['the same field again', same],
  ['different fields', different],
  ['fields without a value', 'a&'.repeat(7_900)],
])('looks for a value of the query after thousands of others: %s', async (_name, padding) => {
  db.ran.length = 0;
  await (await app.get(`/query?${padding}q=${payload}`)).text();
  expect(db.ran).toEqual([]);
});

it('looks for a cookie after thousands of others', async () => {
  db.ran.length = 0;
  const cookie = `${'a=1;'.repeat(3_900)} q=${payload}`;
  await (await fetch(`${app.server.url}/cookie`, { headers: { cookie } })).text();
  expect(db.ran).toEqual([]);
});

it('does not say that something was lost', () => {
  expect(app.events.flatMap(({ findings }) => findings.map(({ ruleId }) => ruleId))).not.toContain(
    'input.untracked',
  );
});
