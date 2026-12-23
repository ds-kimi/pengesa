import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type RequestListener } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createEngine, defineDetector, type Engine, type PengesaConfig } from '@pengesa/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// A real tRPC 11 behind the engine, on its Node, Express and Fetch adapters:
// what is set on one procedure holds however a client joins its calls.

const LOGIN = '/api/trpc/auth.login';
const ALONE = LOGIN;
const BATCHES = {
  'in a batch': '/api/trpc/user.me,auth.login?batch=1',
  'first in a batch': '/api/trpc/auth.login,user.me?batch=1',
  'with an encoded comma': '/api/trpc/user.me%2Cauth.login?batch=1',
  'with `batch=1` twice': '/api/trpc/user.me,auth.login?batch=1&batch=1',
  'behind a name with a slash': '/api/trpc/x%2Fy,auth.login?batch=1',
  'with a slash at the end': '/api/trpc/user.me,auth.login/?batch=1',
};

const root = mkdtempSync(join(tmpdir(), 'pengesa-trpc-'));
/** Procedures that ran since it was last emptied. */
const ran: string[] = [];
let engine: Engine | undefined;
// The packages are only there once they are installed.
// biome-ignore lint/suspicious/noExplicitAny: see above.
type Loaded = any;
const listeners: Record<string, RequestListener> = {};
let close = () => {};
let port = 0;
let adapter = 'node';

function prepare(): void {
  writeFileSync(join(root, 'package.json'), '{"private":true}');
  const names = ['@trpc/server@11.37.2', 'express@5'];
  const flags = ['--no-audit', '--no-fund', '--prefer-offline', '--ignore-scripts'];
  execFileSync('npm', ['install', ...flags, ...names], { cwd: root });
  const load: Loaded = createRequire(join(root, 'package.json'));
  const t = load('@trpc/server').initTRPC.create();
  const says = (name: string) => t.procedure.query(() => ran.push(name));
  const router = t.router({
    user: t.router({ me: says('user.me') }),
    auth: t.router({ login: says('auth.login') }),
  });
  const { createHTTPHandler } = load('@trpc/server/adapters/standalone');
  listeners.node = createHTTPHandler({ router, basePath: '/api/trpc/' });
  const app = load('express')();
  app.use('/api/trpc', load('@trpc/server/adapters/express').createExpressMiddleware({ router }));
  listeners.express = app;
  const { fetchRequestHandler } = load('@trpc/server/adapters/fetch');
  listeners.fetch = async (req, res) => {
    const request = new Request(`http://127.0.0.1${req.url}`);
    const answer = await fetchRequestHandler({ req: request, router, endpoint: '/api/trpc' });
    res.writeHead(answer.status).end(await answer.text());
  };
}

beforeAll(async () => {
  prepare();
  const server = createServer(async (req, res) => {
    const { method = 'GET', url = '/', headers } = req;
    const request = { method, url, headers, socketIp: '192.0.2.1' };
    const { action, blockedBy } = (await engine?.inspect(request)) ?? {};
    if (action === 'block') res.writeHead(blockedBy?.ruleId === 'ratelimit' ? 429 : 403).end();
    else listeners[adapter]?.(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
  close = () => void server.close();
});

afterAll(() => {
  close();
  rmSync(root, { recursive: true, force: true });
});

const ask = async (path: string) => (await fetch(`http://127.0.0.1:${port}${path}`)).status;

function protect(config: PengesaConfig, detectors: Parameters<typeof defineDetector>[0][] = []) {
  engine = createEngine({ mode: 'block', ...config }, { sinks: [], detectors, now: () => 0 });
  ran.length = 0;
}

const watched = defineDetector({
  id: 'app.login',
  on: 'request',
  routes: [`GET ${LOGIN}`],
  why: 'the login is watched',
  check: () => ({ reason: 'login' }),
});

describe.each(['node', 'express', 'fetch'])('tRPC 11, the %s adapter', (name) => {
  const cases = Object.entries({ alone: ALONE, ...BATCHES });

  it.each(cases)('runs `auth.login` when nothing is set on it, %s', async (_, path) => {
    adapter = name;
    protect({});
    await ask(path);
    expect(ran).toContain('auth.login');
  });

  it.each(cases)('holds `restrict`, a limit and a detector, %s', async (_, path) => {
    adapter = name;
    protect({ restrict: [{ path: LOGIN, ips: ['10.0.0.0/8'] }] });
    expect([await ask(path), ran]).toEqual([403, []]);
    protect({ rules: { 'app.login': 'block' } }, [watched]);
    expect([await ask(path), ran]).toEqual([403, []]);
    protect({ rateLimits: [{ id: 'login', path: LOGIN, limit: 2, window: '1m' }] });
    const answers = [await ask(path), await ask(path), await ask(path)];
    expect(answers.map((status) => status === 429)).toEqual([false, false, true]);
    expect(ran.filter((call) => call === 'auth.login')).toHaveLength(2);
  });

  it('counts twenty calls in one address as twenty', async () => {
    adapter = name;
    protect({ rateLimits: [{ id: 'login', path: LOGIN, limit: 19, window: '1m' }] });
    const calls = Array(20).fill('auth.login').join(',');
    expect([await ask(`/api/trpc/${calls}?batch=1`), ran]).toEqual([429, []]);
  });

  it('lets the other procedures through', async () => {
    adapter = name;
    protect({ restrict: [{ path: LOGIN, ips: ['10.0.0.0/8'] }] });
    expect(await ask('/api/trpc/user.me,user.me?batch=1')).toBe(200);
    expect(ran).toEqual(['user.me', 'user.me']);
  });
});
