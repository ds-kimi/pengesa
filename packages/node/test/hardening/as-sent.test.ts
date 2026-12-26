import http from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startApp, type TestApp } from '../support/app.ts';
import { BLOCK, onBody, post, type Users, users } from './support.ts';

// An application does not always use the decoded value. It logs `req.url`,
// keeps the body of a webhook, or reads a cookie by hand, and one escape next
// to the quote then makes the text another one than the decoded value.

let app: TestApp;
let db: Users;
beforeAll(async () => {
  db = users();
  const find = (res: http.ServerResponse, text = '') => void res.end(String(db.find(text).length));
  const stored = (res: http.ServerResponse, text: string) => {
    db.attempt(text);
    res.end();
  };
  app = await startApp(BLOCK, {
    '/cookie': (req, res) => find(res, /\bid=([^;]*)/.exec(req.headers.cookie ?? '')?.[1]),
    '/cookie-name': (req, res) => find(res, req.headers.cookie?.split('=')[0]),
    '/header-name': (req, res) => find(res, Object.keys(req.headers)[0]),
    '/log': (req, res) => find(res, req.url),
    '/by-hand': (req, res) => find(res, req.url?.split('q=')[1]),
    '/segment/': (req, res) =>
      find(res, new URL(req.url ?? '/', 'http://x').pathname.split('/')[2]),
    '/tenant': (req, res) => find(res, req.headers.host?.split('.')[0]),
    '/site': (req, res) => find(res, req.headers.host?.replace('.app.test', '')),
    '/number': (req, res) =>
      onBody(req, (body) => {
        const id = Number(new URLSearchParams(String(body)).get('rowid'));
        res.end(String(db.byId(`${id} AND rowid=${id}`).length));
      }),
    '/store': (req, res) => onBody(req, (body) => stored(res, String(body))),
    '/store-json': (req, res) =>
      onBody(req, (body) => stored(res, JSON.stringify(JSON.parse(String(body))))),
  });
});
afterAll(() => app.server.close());
beforeEach(() => {
  db.ran.length = 0;
  app.events.length = 0;
});

/** A GET that sends the path and the headers as they are; `fetch` would encode them. */
const get = (path: string, headers: Record<string, string>) =>
  new Promise<number | undefined>((resolve, reject) => {
    const { port } = new URL(app.server.url);
    const sent = http.get({ port, host: '127.0.0.1', path, headers }, (res) => {
      res.resume().on('end', () => resolve(res.statusCode));
    });
    sent.on('error', reject);
  });

describe('the head of a request, used without decoding it', () => {
  it.each([
    ['/cookie', { cookie: "a=1; id=%41' OR '1'='1" }],
    ['/cookie', { cookie: "id=x' OR '1'='1" }],
    ['/cookie-name', { cookie: "a' OR 1--=1" }],
    ['/header-name', { "a'||1--": '1' }],
    ["/log?a=%41'||(1)||'", {}],
    ["/log?a=+'||(1)||'", {}],
    ["/log?%41'||(1)||'", {}],
    ["/by-hand?q=%41'||(1)||'", {}],
    [`/segment/"'||1||'`, {}],
    [`/segment/%41'||(1)||'`, {}],
    ['/tenant', { host: "a'||(1)||'.app.test" }],
    ['/site', { host: "a.b'||(1)||'.app.test" }],
  ])('is checked: %s %o', async (path, headers) => {
    expect(await get(path, headers as Record<string, string>)).toBe(403);
    expect(db.ran).toEqual([]);
  });

  it.each([
    ['/cookie', { cookie: 'id=50%25%20off' }],
    ['/cookie-name', { cookie: 'wp-settings[1]=1' }],
    ['/log?q=caf%C3%A9+au+lait&sort=-name', {}],
    ['/log?q=%27quoted%27', {}],
    ['/segment/caf%C3%A9', {}],
    ['/tenant', { host: 'acme.app.test:3000' }],
  ])('passes when it is ordinary: %s %o', async (path, headers) => {
    expect(await get(path, headers as Record<string, string>)).toBe(200);
    expect(app.events).toEqual([]);
  });
});

describe('a body stored whole', () => {
  const form = 'application/x-www-form-urlencoded';
  it.each([
    ['/store', `{"a":"\\u0041'||(1)||'"}`, 'application/json'],
    ['/store', "a=%41'||(1)||'", form],
    ['/store-json', JSON.stringify({ a: `say "a"'||(1)||'` }), 'application/json'],
    ['/store-json', JSON.stringify({ a: { b: `a\n'||(1)||'` } }), 'application/json'],
  ])('is checked: %s %s', async (path, body, type) => {
    await post(app.server.url + path, body, { 'content-type': type });
    expect(db.ran).toEqual([]);
    expect(app.events[0]?.findings[0]?.ruleId).toBe('sqli.sink');
  });

  it.each([
    ['/store-json', JSON.stringify({ a: 'say "hi"\nand go -- now; or not' }), 'application/json'],
    ['/store', 'a=caf%C3%A9+au+lait&b=1', form],
    ['/number', 'rowid=1', form],
  ])('passes when it is ordinary: %s %s', async (path, body, type) => {
    await post(app.server.url + path, body, { 'content-type': type });
    expect(db.ran).toHaveLength(1);
    expect(app.events).toEqual([]);
  });
});
