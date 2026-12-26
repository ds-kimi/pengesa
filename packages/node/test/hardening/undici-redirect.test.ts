import { AsyncResource } from 'node:async_hooks';
import { channel } from 'node:diagnostics_channel';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { quietStore } from '../../src/detectors/quiet.ts';
import { param, startApp, type TestApp } from '../support/app.ts';

// undici's redirect interceptor sends the next request from the callback of a
// socket, which another request may have opened. The package is not a
// dependency here: the messages it publishes are, in its order.

let app: TestApp;
let first: object;
let later: (() => void) | undefined;
const publish = (name: string, message: object) => channel(`undici:${name}`).publish(message);
const socket = { remoteAddress: '127.0.0.1', remotePort: 80, destroy() {} };

beforeAll(async () => {
  app = await startApp(
    { mode: 'monitor' },
    {
      '/': (req, res) => {
        first = { origin: param(req.url, 'v') };
        const create = () => publish('request:create', { request: first });
        // As a `nextTick` of this request would run it, whoever's turn it is.
        if (later) later = AsyncResource.bind(create);
        else create();
        res.end();
      },
      '/event': (req, res) => {
        first = { origin: param(req.url, 'v') };
        quietStore().run(true, () => publish('request:create', { request: first }));
        res.end();
      },
    },
  );
});
afterAll(() => app.server.close());

it('checks where a redirect goes when it is followed outside any request', async () => {
  await (await app.get('/?v=http%3A%2F%2Ffiles.example.com')).text();
  const headers = [Buffer.from('Location'), Buffer.from('http://localhost/')];
  publish('request:headers', { request: first, response: { statusCode: 302, headers } });
  publish('request:trailers', { request: first, trailers: [] });
  const second = { origin: 'http://localhost' };
  publish('request:create', { request: second });
  publish('client:sendHeaders', { request: second, headers: '', socket });
  expect(app.events.map((event) => event.findings[0]?.ruleId)).toEqual(['ssrf.sink']);

  // A request made later by nobody's callback belongs to nobody.
  await Promise.resolve();
  const third = { origin: 'http://localhost' };
  publish('request:create', { request: third });
  publish('client:sendHeaders', { request: third, headers: '', socket });
  expect(app.events).toHaveLength(1);
});

it('gives a request to the one that makes it, while the response of another ends', async () => {
  app.events.length = 0;
  await (await app.get('/?v=http%3A%2F%2Ffiles.example.com')).text();
  const ended = first;
  later = () => {};
  await (await app.get('/?v=http%3A%2F%2Flocalhost')).text();
  publish('request:trailers', { request: ended, trailers: [] });
  later();
  publish('client:sendHeaders', { request: first, headers: '', socket });
  expect(app.events.map((event) => event.findings[0]?.value)).toEqual(['http://localhost']);
});

it('follows a redirect answered through a forward proxy, which gets the whole URL as path', async () => {
  app.events.length = 0;
  later = undefined;
  await (await app.get('/?v=http%3A%2F%2Ffiles.example.com')).text();
  Object.assign(first, { origin: 'http://proxy.test:3128', path: 'http://files.example.com/go' });
  const headers = [Buffer.from('Location'), Buffer.from('http://localhost/')];
  publish('request:headers', { request: first, response: { statusCode: 302, headers } });
  publish('request:trailers', { request: first, trailers: [] });
  const second = { origin: 'http://localhost', path: '/' };
  publish('request:create', { request: second });
  publish('client:sendHeaders', { request: second, headers: '', socket });
  expect(app.events.map((event) => event.findings[0]?.ruleId)).toEqual(['ssrf.sink']);
});

it('checks a request written from the socket of an event, and no event written from another', async () => {
  app.events.length = 0;
  later = undefined;
  await (await app.get('/?v=http%3A%2F%2Flocalhost')).text();
  const send = (request: object) => publish('client:sendHeaders', { request, headers: '', socket });
  const asked = first;
  quietStore().run(true, () => send(asked));
  expect(app.events.map((event) => event.findings[0]?.ruleId)).toEqual(['ssrf.sink']);

  app.events.length = 0;
  await (await app.get('/event?v=http%3A%2F%2Flocalhost')).text();
  send(first);
  expect(app.events).toEqual([]);
});

it('follows a redirect that is answered on the socket of an event', async () => {
  app.events.length = 0;
  later = undefined;
  await (await app.get('/?v=http%3A%2F%2Ffiles.example.com')).text();
  const headers = [Buffer.from('Location'), Buffer.from('http://localhost/')];
  const second = { origin: 'http://localhost' };
  quietStore().run(true, () => {
    publish('request:headers', { request: first, response: { statusCode: 302, headers } });
    publish('request:trailers', { request: first, trailers: [] });
    publish('request:create', { request: second });
    publish('client:sendHeaders', { request: second, headers: '', socket });
  });
  expect(app.events.map((event) => event.findings[0]?.ruleId)).toEqual(['ssrf.sink']);
});
