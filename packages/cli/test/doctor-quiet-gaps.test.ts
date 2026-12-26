import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { StatusSnapshot } from '@pengesa/node/internal';
import { describe, expect, it } from 'vitest';
import { cli, json, project } from './support/project.ts';

const PRELOAD = "import { install } from 'pengesa/node';\ninstall({ mode: 'block' });\n";
const LOADED = 'node --import ./pengesa.mjs server.js';

const app = (scripts: Record<string, string>, files: Record<string, string> = {}) =>
  project({ 'package.json': json({ scripts, dependencies: { express: '5.0.0' } }), ...files });

const route = (method: string, path: string, statuses: Record<string, number> = { '2xx': 1 }) => ({
  ...{ method, path, hits: 1, statuses, sinks: [], params: [], body: {} },
});

async function doctor(over: Partial<StatusSnapshot>, root = app({ start: LOADED })) {
  const status = {
    ...{ schema: 1, pid: process.pid, root, version: '0.0.0', startedAt: '', updatedAt: '' },
    ...{ config: {}, mode: 'monitor', forcedByEnv: false, trustProxy: 1, rateLimits: 0 },
    ...{ store: 'memory', hooks: [], callsWithoutContext: 0, requestRules: 0 },
    ...{ requests: { seen: 4, forwarded: 4 }, ...over },
  };
  writeFileSync(join(root, 's.json'), JSON.stringify(status));
  return cli(root, 'doctor', '--status', 's.json');
}

it('doctor goes on when .env and Dockerfile are folders, as Docker leaves them', async () => {
  const { stdout, stderr } = await doctor(
    {},
    app({ start: LOADED }, { 'pengesa.mjs': PRELOAD, '.env/x': '', 'Dockerfile/x': '' }),
  );
  expect(stderr).toBe('');
  expect(stdout).toContain('mode monitor');
});

describe('doctor on a path that no request takes', () => {
  const config: StatusSnapshot['config'] = {
    rateLimits: [
      { id: 'a', path: '/logn', limit: 1, window: '1m' },
      { id: 'b', path: '/login', methods: ['post'], limit: 1, window: '1m' },
      { id: 'c', limit: 1, window: '1m' },
    ],
    restrict: [{ path: '/users/*/keys', ips: ['10.0.0.1'] }],
  };
  const detectors: StatusSnapshot['detectors'] = [
    { id: 'app.a', on: 'sql', off: false, routes: ['GET /invoice/:id'] },
    { id: 'app.b', on: 'sql', off: false, routes: ['GET /users/:id/keys', 'JOB /x'] },
    { id: 'app.c', on: 'sql', off: false },
  ];
  const routes = [route('POST', '/login', { '4xx': 1 }), route('GET', '/users/:id/keys')];

  it('names the settings that no request reached, and no other', async () => {
    const { stdout } = await doctor({ config, detectors, routes });
    expect(stdout).toContain(
      'path of rateLimits[0] (/logn), app.a (GET /invoice/:id). Use that part',
    );
    expect((await doctor({ config, detectors, routes: [] })).stdout).not.toContain('came yet');
  });

  it('says that restrict on one page leaves the pages below it open', async () => {
    const restrict = [{ path: '/admin', ips: ['10.0.0.1'] }];
    const below = [route('GET', '/admin', { '4xx': 1 }), route('GET', '/admin/users')];
    const { stdout } = await doctor({ config: { restrict }, routes: below });
    expect(stdout).toContain(
      '/admin/users is open to every address. To close both, write /admin/**',
    );
    const missing = [route('GET', '/admin/users', { '4xx': 1 })];
    expect((await doctor({ config: { restrict }, routes: missing })).stdout).not.toContain('below');
    const both = [...restrict, { path: '/admin/*', ips: ['10.0.0.1'] }];
    const closed = await doctor({ config: { restrict: both }, routes: below });
    expect(closed.stdout).not.toContain('below');
  });
});

describe('doctor on the ways the app is started', () => {
  const files = { 'pengesa.mjs': PRELOAD, Dockerfile: 'FROM node:24\nCMD ["node", "server.js"]\n' };

  it('names those that leave the preload file out', async () => {
    const root = app({ dev: LOADED, start: 'node server.js', build: 'node build.js' }, files);
    const { stdout } = await doctor({}, root);
    expect(stdout).toContain(
      'the script "start", Dockerfile: starts the app without pengesa.mjs. Unless NODE_OPTIONS',
    );
    // The adapter is mounted in the app as well: it is there however the app starts.
    expect((await doctor({ requestRules: 30 }, root)).stdout).not.toContain('starts the app');
  });

  it('is quiet when each of them loads it', async () => {
    const Dockerfile = 'FROM node:24\nENV NODE_OPTIONS="--import ./pengesa.mjs"\nCMD node a.js\n';
    const root = app({ dev: LOADED, start: LOADED, 'start:css': 'vite' }, { ...files, Dockerfile });
    expect((await doctor({}, root)).stdout).not.toContain('starts the app');
  });

  it('warns of a kill switch in .env that the app did not get', async () => {
    const root = app({ start: LOADED }, { ...files, '.env': 'A=1\nPENGESA_MODE="off"\n' });
    const { code, stdout } = await doctor({ mode: 'block' }, root);
    expect(code).toBe(1);
    expect(stdout).toContain(
      'WARN  .env sets PENGESA_MODE=off, and the running app did not get it',
    );
    const forced = await doctor({ mode: 'off', forcedByEnv: true }, root);
    expect(forced.stdout).not.toContain('did not get it');
  });

  it('init says that the script it tells to run needs the flag too', async () => {
    const dev = { dev: 'tsx watch server.ts', start: 'node server.js' };
    expect((await cli(app(dev), 'init')).stdout).toContain('The script "dev" starts the app too');
    expect((await cli(app({ start: 'node a.js' }), 'init')).stdout).not.toContain('"dev"');
  });
});

it('says in how many requests the rules ran out of time', async () => {
  const some = await doctor({ requests: { seen: 9, forwarded: 9, cut: 1 } });
  expect(some.stdout).toContain('note  in 1 of 9 requests the request rules ran out of time');
  const most = await doctor({ requests: { seen: 9, forwarded: 9, cut: 8 } });
  expect(most.code).toBe(1);
  expect(most.stdout).toContain('WARN  in 8 of 9 requests');
});
