import http from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pengesa } from '../src/index.ts';
import { type Running, recorder, startApp, versions } from './support/app.ts';

// Hono decodes the escapes that are valid and leaves the others, and it does
// so in the URL as `Request` writes it: a `'` sent bare is `%27` there, and
// next to a broken escape it stays that.

const record = recorder();
const middleware = pengesa(
  { mode: 'block', rules: { 'sqli.sink': 'block' } },
  { log: false, sinks: record.sinks, onError: record.onError },
);

describe.each(Object.entries(versions))('broken escapes: %s', (_name, Hono) => {
  let app: Running;
  beforeAll(async () => {
    app = await startApp(Hono, middleware, (routes, find) => {
      routes.get('/path/*', (c) => c.json(find(c.req.path)));
      routes.get('/param/:name', (c) => c.json(find(c.req.param('name'))));
      routes.get('/url', (c) => c.json(find(c.req.url)));
    });
  });
  afterAll(() => app.close());
  beforeEach(() => {
    app.ran.length = 0;
  });

  /** `fetch` would write the URL again. */
  const get = (path: string) =>
    new Promise<number | undefined>((resolve, reject) => {
      const { port } = new URL(app.url);
      const sent = http.get({ port, host: '127.0.0.1', path }, (res) => {
        res.resume().on('end', () => resolve(res.statusCode));
      });
      sent.on('error', reject);
    });

  it.each([
    "/users?name=%27||(1)||'%ff",
    '/users?name=%27||(1)||%27%ff',
    '/param/%27||(1)||%27%ff',
    "/param/%41'||(1)||'%zz",
    '/path/%27||(1)||%27%2F',
    '/path/%27||(1)||%27%252F',
  ])('%s does not run', async (path) => {
    expect(await get(path)).toBe(403);
    expect(app.ran).toEqual([]);
  });

  it.each(['/users?name=100%', '/param/caf%C3%A9%20%26%20bar', '/path/a%2Fb%20c', '/url?a=%41'])(
    '%s runs',
    async (path) => {
      expect(await get(path)).toBe(200);
      expect(app.ran).toHaveLength(1);
    },
  );
});
