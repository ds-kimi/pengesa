import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { currentContext } from '../../src/context/context.ts';
import { checkedLookup } from '../../src/sinks/outbound/dns/lookup.ts';
import { startApp, type TestApp } from '../support/app.ts';
import { BLOCK } from './support.ts';

// A client forges `Host` with a name of its own. The application calls
// itself by that name, and the DNS of the client gives several addresses: the
// socket tries the next when one does not answer.

let app: TestApp;
let answer: string[] = [];

beforeAll(async () => {
  app = await startApp(BLOCK, {
    '/': async (req, res) => {
      const context = currentContext();
      if (!context) return;
      const list = answer.map((address) => ({ address, family: 4 }));
      const lookup = checkedLookup((_name, _options, done) => done(null, list), context, {
        host: String(req.headers['x-forwarded-host']),
        port: context.local?.port,
      });
      const error = await new Promise((resolve) => lookup('me.test', { all: true }, resolve));
      if (!error) res.end('dialled');
    },
  });
});
afterAll(() => app.server.close());
beforeEach(() => void app.events.splice(0));

const ask = async (addresses: string[]) => {
  answer = addresses;
  const headers = { 'x-forwarded-host': 'me.test' };
  return (await fetch(app.server.url, { headers })).status;
};

it('refuses an answer with an internal address behind the one of the server', async () => {
  expect(await ask(['127.0.0.1', '10.0.0.5'])).toBe(403);
  expect(await ask(['10.0.0.5', '127.0.0.1'])).toBe(403);
  expect(app.events).toHaveLength(2);
});

it('lets the application call itself', async () => {
  expect(await ask(['127.0.0.1', '::1'])).toBe(200);
  expect(app.events).toEqual([]);
});
