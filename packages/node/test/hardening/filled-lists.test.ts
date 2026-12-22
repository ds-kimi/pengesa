import { channel } from 'node:diagnostics_channel';
import dns from 'node:dns';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { param, startApp, type TestApp } from '../support/app.ts';
import { BLOCK } from './support.ts';

// What a request led to is remembered in lists, and the servers of an
// attacker can fill them: more redirects than one chain has, more addresses
// than an ordinary name. What comes after has to be remembered all the same.

let app: TestApp;
let connections = 0;
const inner = http.createServer((_req, res) => void res.end('INTERNAL'));
inner.on('connection', () => connections++);

const answers: Record<string, string[]> = {
  'crowd.example': Array.from({ length: 200 }, (_, i) => `10.0.0.${i}`),
  'last.example': ['127.0.0.1'],
};
const lookup = dns.lookup;

const publish = (name: string, message: object) => channel(`undici:${name}`).publish(message);

/** One answer of `from` that sends the client to `to`, as undici tells of it. */
function redirect(from: string, to: string): void {
  const request = { origin: from };
  const headers = [Buffer.from('location'), Buffer.from(to)];
  publish('request:create', { request });
  publish('request:headers', { request, response: { statusCode: 302, headers } });
}

const dial = (host: string) =>
  new Promise<string>((resolve) => {
    const { port } = inner.address() as AddressInfo;
    http
      .get({ host, port, agent: false }, (res) => void res.resume().on('end', () => resolve('in')))
      .on('error', () => resolve('refused'));
  });

const resolveAll = (name: string) =>
  new Promise<string[]>((resolve) => {
    dns.lookup(name, { all: true }, (_error, found) => resolve(found.map((a) => a.address)));
  });

beforeAll(async () => {
  await new Promise<void>((resolve) => inner.listen(0, '127.0.0.1', resolve));
  const fake = (name: string, options: object, done: (...a: unknown[]) => void) => {
    const found = answers[name]?.map((address) => ({ address, family: 4 }));
    return found ? done(null, found) : lookup(name, options, done);
  };
  dns.lookup = fake as unknown as typeof dns.lookup;
  app = await startApp(BLOCK, {
    '/links': async (req, res) => {
      const start = param(req.url, 'v');
      for (let i = 0; i < 100; i++) redirect(start, `http://hop${i}.example/`);
      const { port } = inner.address() as AddressInfo;
      redirect(start, `http://127.0.0.1:${port}/`);
      res.end(await dial('127.0.0.1'));
    },
    '/names': async (req, res) => {
      await resolveAll(param(req.url, 'v'));
      const [address] = await resolveAll(param(req.url, 'w'));
      res.end(await dial(address as string));
    },
  });
});

afterAll(async () => {
  dns.lookup = lookup;
  await app.server.close();
  inner.close();
});

it.each([
  ['/links?v=http%3A%2F%2Fstart.example', 'a hundred redirects'],
  ['/names?v=crowd.example&w=last.example', 'a name with two hundred addresses'],
])('%s: refuses the internal address that comes after %s', async (path) => {
  connections = 0;
  app.events.length = 0;
  expect((await app.get(path)).status).toBe(403);
  expect(connections).toBe(0);
  expect(app.events[0]?.findings[0]?.ruleId).toBe('ssrf.sink');
});
