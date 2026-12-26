import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { param, startApp, type TestApp } from '../support/app.ts';
import { readBody } from '../support/server.ts';
import { BLOCK, post, type Users, users } from './support.ts';

// One character that pengesa decodes in another way than the application, and
// the value it knows is no longer the one in the query.

const MARK = '%EF%BB%BF';
const FORM = 'application/x-www-form-urlencoded';
const MULTI = 'multipart/form-data; boundary=b';

let app: TestApp;
let db: Users;
beforeAll(async () => {
  db = users();
  const formOf = async (req: Parameters<typeof readBody>[0]) =>
    new Response(await readBody(req), {
      headers: { 'content-type': req.headers['content-type'] ?? '' },
    }).formData();
  app = await startApp(BLOCK, {
    '/query': (req, res) => void res.end(String(db.find(param(req.url, 'q')).length)),
    '/cookie': (req, res) => {
      const sent = /\bid=([^;]*)/.exec(req.headers.cookie ?? '')?.[1] ?? '';
      res.end(String(db.find(decodeURIComponent(sent)).length));
    },
    '/part/': (req, res) =>
      void res.end(String(db.find(decodeURIComponent(req.url?.split('/')[2] ?? '')).length)),
    '/form': async (req, res) => {
      const [first] = [...(await formOf(req)).values()];
      db.attempt(typeof first === 'string' ? first : (first?.name ?? ''));
      res.end();
    },
    '/names': async (req, res) => {
      db.attempt([...(await formOf(req)).keys()][0] ?? '');
      res.end();
    },
  });
});
afterAll(() => app.server.close());
beforeEach(() => {
  db.ran.length = 0;
  app.events.length = 0;
});

describe('a byte order mark in the middle of a value', () => {
  it.each([`/query?q=x${MARK}'%20OR%20'1'='1`, `/part/x${MARK}'%20OR%20'1'='1`])(
    'does not hide it: %s',
    async (path) => {
      expect((await app.get(path)).status).toBe(403);
      expect(db.ran).toEqual([]);
    },
  );

  it('does not hide a cookie or a field of a form', async () => {
    const cookie = `id=x${MARK}'%20OR%20'1'='1`;
    expect((await fetch(`${app.server.url}/cookie`, { headers: { cookie } })).status).toBe(403);
    await post(`${app.server.url}/form`, `q=x${MARK}'+OR+'1'='1`, { 'content-type': FORM });
    expect(db.ran).toEqual([]);
  });

  it('passes in an ordinary value', async () => {
    expect((await app.get(`/query?q=caf${MARK}%C3%A9`)).status).toBe(200);
    expect(app.events).toEqual([]);
  });
});

describe('a name in a form, in which `formData()` resolves %22, %0A and %0D alone', () => {
  const part = (head: string) =>
    `--b\r\nContent-Disposition: form-data; ${head}\r\n\r\nv\r\n--b--\r\n`;
  it.each([
    ['/form', part(`name="f"; filename="a%22%41'||(1)||'"`)],
    ['/names', part(`name="a%0a%41'||(1)||'"`)],
  ])('is checked: %s %s', async (path, body) => {
    await post(app.server.url + path, body, { 'content-type': MULTI });
    expect(db.ran).toEqual([]);
    expect(app.events[0]?.findings[0]?.ruleId).toBe('sqli.sink');
  });

  it('passes when it is ordinary', async () => {
    const body = part('name="f"; filename="50%25 %22off%22.png"');
    await post(`${app.server.url}/form`, body, { 'content-type': MULTI });
    expect(db.ran).toHaveLength(1);
    expect(app.events).toEqual([]);
  });
});
