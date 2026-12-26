import { afterAll, beforeAll, expect, it } from 'vitest';
import { startApp, type TestApp } from '../support/app.ts';
import { readBody } from '../support/server.ts';
import { ATTACK, BLOCK, post, type Users, users } from './support.ts';

let app: TestApp;
let db: Users;
beforeAll(async () => {
  db = users();
  app = await startApp(BLOCK, {
    '/form': async (req, res) => {
      const headers = { 'content-type': req.headers['content-type'] ?? '' };
      const form = await new Response(await readBody(req), { headers }).formData();
      db.attempt(String(form.get('q')));
      res.end();
    },
  });
});
afterAll(() => app.server.close());

// 100,000 names in the head of one part made more values than a call takes as
// arguments. Reading the request threw, and pengesa let the query through.
it('a field whose part has 100,000 names is checked', async () => {
  const names = Array.from({ length: 100_000 }, (_, n) => `;name=${n.toString(36)}`).join('');
  const field = (head: string, value: string) => [
    '--b',
    `Content-Disposition: form-data; ${head}`,
    '',
    value,
  ];
  const lines = [...field('name="q"', ATTACK), ...field(`x=1${names}`, '1'), '--b--', ''];
  const body = lines.join('\r\n');
  await post(`${app.server.url}/form`, body, { 'content-type': 'multipart/form-data; boundary=b' });
  expect(app.errors).toEqual([]);
  expect(app.events[0]?.findings[0]?.ruleId).toBe('sqli.sink');
  expect(db.ran).toEqual([]);
});
