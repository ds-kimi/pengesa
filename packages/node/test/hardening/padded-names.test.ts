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

// 150,000 names in the head of one part made more values than a call takes as
// arguments. Reading the request threw, and pengesa let the query through.
it('a field whose part has 150,000 names is checked', async () => {
  const names = Array.from({ length: 150_000 }, (_, n) => `;name=${n.toString(36)}`).join('');
  const field = (head: string, value: string) =>
    `--b\r\nContent-Disposition: form-data; ${head}\r\n\r\n${value}\r\n`;
  const body = `${field('name="q"', ATTACK)}${field('name="z"', '1')}`;
  const padded = `${body}--b\r\nX-Pad: 1\r\nContent-Disposition: form-data${names}\r\n\r\n1\r\n--b--\r\n`;
  const type = 'multipart/form-data; boundary=b';
  await post(`${app.server.url}/form`, padded.slice(0, 1_000_000), { 'content-type': type });
  await post(`${app.server.url}/form`, padded, { 'content-type': type });
  expect(db.ran).toEqual([]);
});
