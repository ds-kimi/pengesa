import childProcess from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { install, startupLine } from '../src/index.ts';
import { param, startApp, type TestApp } from './support/app.ts';
import type { Handler } from './support/server.ts';

const root = fs.mkdtempSync(join(tmpdir(), 'pengesa-monitor-'));
const pub = join(root, 'public');
// Forward slashes and `sh` on Windows too: see test/shell.test.ts.
const marker = join(root, 'ran').replaceAll('\\', '/');
const SH: { shell?: string } = process.platform === 'win32' ? { shell: 'sh' } : {};
fs.mkdirSync(pub);
fs.writeFileSync(join(root, 'secret.txt'), 'SECRET');
let app: TestApp;
let port: number;

// Answers `/hop` with a redirect to itself under another name, the way an
// attacker's server sends a fetcher on to an internal address.
const remote = http.createServer((req, res) => {
  if (req.url === '/hop') res.writeHead(302, { location: `http://localhost:${port}/internal` });
  res.end('REACHED');
});

const text =
  (run: (value: string) => unknown): Handler =>
  async (req, res) => {
    const out = await run(param(req.url, 'v'));
    res.end(String(out));
  };

const routes: Record<string, Handler> = {
  '/exec': text((v) => childProcess.execSync(`echo ${v}`, SH)),
  '/read': text((v) => fs.readFileSync(join(pub, v))),
  '/fetch': text(async (v) => (await fetch(v)).text()),
};

beforeAll(async () => {
  await new Promise<void>((resolve) => remote.listen(0, resolve));
  port = (remote.address() as AddressInfo).port;
  app = await startApp({}, routes);
});
afterAll(async () => {
  await app.server.close();
  remote.closeAllConnections();
  await new Promise((resolve) => remote.close(resolve));
  fs.rmSync(root, { recursive: true, force: true });
});
beforeEach(() => {
  app.events.length = 0;
});

const get = (route: string, value: string) => app.get(`${route}?v=${encodeURIComponent(value)}`);
const reasons = () => app.events.flatMap((event) => event.findings.map((f) => f.reason));

describe('monitor mode: builtin sinks report and let the call through', () => {
  it('runs the command', async () => {
    const res = await get('/exec', `x; touch ${marker}`);
    expect(res.status).toBe(200);
    expect(fs.existsSync(marker)).toBe(true);
    expect(app.events).toHaveLength(1);
    expect(app.events[0]).toMatchObject({ type: 'flag', mode: 'monitor' });
    expect(app.events[0]?.findings[0]).toMatchObject({ ruleId: 'shell.sink', wouldBlock: false });
  });

  it('reads the file, and reports one open once', async () => {
    const res = await get('/read', '../secret.txt');
    expect(await res.text()).toBe('SECRET');
    expect(app.events).toHaveLength(1);
    expect(app.events[0]?.findings[0]).toMatchObject({ ruleId: 'path.sink' });
  });

  it('follows a redirect chain hop by hop', async () => {
    const res = await get('/fetch', `http://127.0.0.1:${port}/hop`);
    expect(await res.text()).toBe('REACHED');
    expect(reasons()).toHaveLength(2);
    expect(reasons()[0]).toContain('request value names a loopback host');
    expect(reasons()[1]).toContain('through a redirect');
  });

  it('names the three hooks in the startup line', () => {
    const line = startupLine(install());
    for (const name of ['child_process', 'net.connect', 'fs']) {
      expect(line).toMatch(new RegExp(`${name}: active \\(\\d+ calls seen\\)`));
    }
    expect(app.errors).toEqual([]);
  });
});
