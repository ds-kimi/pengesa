import dns from 'node:dns';
import fs from 'node:fs';
import net, { type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { param, startApp, type TestApp } from '../support/app.ts';
import type { Handler } from '../support/server.ts';
import { BLOCK } from './support.ts';

// Other ways to the same calls: constructors that are no globals, arguments
// that are not strings, a resolver of one's own, a file of secrets by name.

const root = fs.mkdtempSync(join(tmpdir(), 'pengesa-ways-'));
const server = net.createServer((socket) => socket.end());
let app: TestApp;
let port = 0;

const answer =
  (run: (value: string) => unknown): Handler =>
  async (req, res) => {
    const text = await Promise.resolve(param(req.url, 'v'))
      .then(run)
      .catch((error: Error) => `failed: ${error.message}`);
    if (!res.headersSent) res.end(String(text));
  };

type Compile = new (...args: unknown[]) => () => unknown;
type Legacy = { createScript(code: string): vm.Script };
const constructorOf = (fn: object) => fn.constructor as Compile;
const quoted = (v: string) => `return '${v}'`;

const connect = (at: unknown, host: string) =>
  new Promise((resolve, reject) => {
    const socket = new net.Socket();
    socket.on('error', reject).on('connect', () => resolve('connected'));
    socket.connect(at as number, host);
  });

const routes: Record<string, Handler> = {
  '/names': answer((v) => new (Function as unknown as Compile)(['a', 'b'], quoted(v))()),
  '/async': answer((v) => new (constructorOf(async () => {}))(quoted(v))()),
  '/generator': answer((v) => new (constructorOf(function* () {}))(quoted(v))()),
  '/script': answer((v) => new vm.Script(Buffer.from(`'${v}'`) as never).runInThisContext()),
  '/create-script': answer((v) =>
    (vm as never as Legacy).createScript(`'${v}'`).runInThisContext(),
  ),
  '/mail': answer(async (v) => {
    const [mx] = await dns.promises.resolveMx(v.slice(v.indexOf('@') + 1));
    return connect(port, mx?.exchange as string);
  }),
  '/service': answer(async (v) => {
    const [srv] = await dns.promises.resolveSrv(`_chat._tcp.${v}`);
    return connect(port, srv?.name as string);
  }),
  '/port': answer((v) => connect(`0x${port.toString(16)}`, v)),
  '/resolver': answer(async (v) => {
    const [address] = await new dns.promises.Resolver().resolve4(v);
    return connect(port, address as string);
  }),
  '/file': answer((v) => fs.readFileSync(join(root, v), 'utf8')),
};

beforeAll(async () => {
  vi.spyOn(dns.promises.Resolver.prototype, 'resolve4').mockResolvedValue(['127.0.0.1'] as never);
  vi.spyOn(dns.promises, 'resolveMx').mockResolvedValue([{ exchange: 'localhost', priority: 1 }]);
  vi.spyOn(dns.promises, 'resolveSrv').mockResolvedValue([{ name: 'localhost' }] as never);
  for (const name of ['.env', '.env.local', '.env.example', 'notes.txt'])
    fs.writeFileSync(join(root, name), 'CONTENT');
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
  const rules = { ...BLOCK.rules, 'code.sink': 'block' } as const;
  app = await startApp({ ...BLOCK, rules }, routes);
});

afterAll(async () => {
  vi.restoreAllMocks();
  await app.server.close();
  server.close();
  fs.rmSync(root, { recursive: true });
});

const get = async (path: string, value: string) => {
  app.events.length = 0;
  const res = await app.get(`${path}?v=${encodeURIComponent(value)}`);
  return [res.status, app.events.map((event) => event.findings[0]?.ruleId)];
};

const CODE = "'+process.pid+'";

it.each([
  ['/names', CODE, 'code.sink'],
  ['/async', CODE, 'code.sink'],
  ['/generator', CODE, 'code.sink'],
  ['/script', CODE, 'code.sink'],
  ['/create-script', CODE, 'code.sink'],
  ['/mail', 'ann@files.example.com', 'ssrf.sink'],
  ['/service', 'files.example.com', 'ssrf.sink'],
  ['/port', '127.0.0.1', 'ssrf.sink'],
  ['/resolver', 'files.example.com', 'ssrf.sink'],
  ['/file', '.env', 'path.sink'],
  ['/file', './.env.local', 'path.sink'],
  ['/file', '.env/x/..', 'path.sink'],
  // Windows opens `.env` for both.
  ['/file', '.env/', 'path.sink'],
  ['/file', '.env::$DATA', 'path.sink'],
])('%s refuses %s', async (path, value, rule) => {
  expect(await get(path, value)).toEqual([403, [rule]]);
});

it.each([
  ['/names', 'hello world; really'],
  ['/async', 'a + b'],
  ['/script', 'it is fine'],
  ['/file', '.env.example'],
  ['/file', 'notes.txt'],
])('%s lets %s through', async (path, value) => {
  expect(await get(path, value)).toEqual([200, []]);
});
