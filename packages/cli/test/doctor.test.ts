import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { StatusSnapshot } from '@pengesa/node/internal';
import { describe, expect, it } from 'vitest';
import { cli, installed, json, project } from './support/project.ts';

const app = (next: string, extra: Record<string, string> = {}) =>
  project({
    'package.json': json({ dependencies: { next, pg: '8.23.1', mysql2: '3.27.0' } }),
    ...installed('next', next),
    ...extra,
  });

function snapshot(over: Partial<StatusSnapshot> = {}): StatusSnapshot {
  return {
    schema: 1,
    pid: process.pid,
    root: '/app',
    version: '0.0.0',
    startedAt: '2026-12-19T10:00:00.000Z',
    updatedAt: '2026-12-19T10:05:00.000Z',
    config: { mode: 'monitor' },
    mode: 'monitor',
    forcedByEnv: false,
    trustProxy: false,
    rateLimits: 0,
    store: 'memory',
    hooks: [
      { name: 'http.dispatch', status: 'active', calls: 12 },
      { name: 'pg', status: 'installed', calls: 0 },
      { name: 'mysql2', status: 'not-on-disk', calls: 0 },
      { name: 'mongodb', status: 'not-on-disk', calls: 0 },
    ],
    callsWithoutContext: 3,
    requests: { seen: 12, forwarded: 0 },
    ...over,
  };
}

async function doctorWith(status: StatusSnapshot, next = '16.5.3') {
  const root = app(next);
  const file = join(root, 'status.json');
  writeFileSync(file, JSON.stringify(status));
  return cli(root, 'doctor', '--status', file);
}

describe('pengesa doctor', () => {
  it('warns about a vulnerable Next and says which release fixes it', async () => {
    const root = app('15.2.2');
    const { code, stdout } = await cli(root, 'doctor', '--status', '/nonexistent');
    expect(code).toBe(1);
    expect(stdout).toContain('WARN  next 15.2.2 is open to CVE-2025-29927');
    expect(stdout).toContain('Upgrade to 15.2.3 or later.');
    // Printed resolved from the project: `C:\nonexistent` on Windows.
    expect(stdout).toContain(`No running app found (${resolve(root, '/nonexistent')})`);
  });

  it('passes a patched Next with no running app', async () => {
    const { code, stdout } = await cli(app('16.5.3'), 'doctor', '--status', '/nonexistent');
    expect(code).toBe(0);
    expect(stdout).toContain('ok    next 16.5.3: outside the advisories');
  });

  it('reports hooks in the words of the startup line', async () => {
    const { code, stdout } = await doctorWith(snapshot());
    expect(stdout).toContain('ok    http.dispatch: active (12 calls seen)');
    expect(stdout).toContain('note  pg: installed, not yet seen');
    expect(stdout).toContain(
      'WARN  mysql2: not on disk: bundled or not installed; use guard(), although package.json declares it',
    );
    expect(stdout).not.toContain('mongodb');
    expect(stdout).toContain('3 sink call(s) ran outside any request');
    expect(stdout).toContain('note  mode monitor');
    expect(code).toBe(1);
  });

  it('checks trustProxy against the traffic seen', async () => {
    const behindProxy = await doctorWith(snapshot({ requests: { seen: 10, forwarded: 10 } }));
    expect(behindProxy.stdout).toContain(
      '10 of 10 requests came with X-Forwarded-For but trustProxy is off',
    );
    const trustAll = await doctorWith(snapshot({ trustProxy: true }));
    expect(trustAll.stdout).toContain('WARN  trustProxy: true trusts every X-Forwarded-For hop');
    const unused = await doctorWith(snapshot({ trustProxy: 1 }));
    expect(unused.stdout).toContain(
      'trustProxy is set but none of 12 requests came through a proxy',
    );
  });

  it('warns about an allow entry by ip while trustProxy is off', async () => {
    const config = { allow: [{ ip: '10.0.0.0/8' }] };
    const off = await doctorWith(snapshot({ config }));
    expect(off.stdout).toContain('WARN  allow[0] matches ip 10.0.0.0/8 but trustProxy is off');
    expect(off.stdout).toContain('every rule, sink rules included, is skipped');
    const trusted = await doctorWith(snapshot({ config, trustProxy: 1 }));
    expect(trusted.stdout).not.toContain('allow[0]');
  });

  it('warns about a restrict entry while trustProxy is off', async () => {
    const config = { restrict: [{ path: '/admin/**', ips: ['10.0.0.0/8'] }] };
    const off = await doctorWith(snapshot({ config }));
    expect(off.stdout).toContain(
      'WARN  restrict[0] limits /admin/** by address but trustProxy is off',
    );
    const trusted = await doctorWith(snapshot({ config, trustProxy: 1 }));
    expect(trusted.stdout).not.toContain('restrict[0]');
  });

  it('reports the kill switch, the mode and the rate-limit store', async () => {
    const forced = await doctorWith(
      snapshot({ mode: 'monitor', forcedByEnv: true, rateLimits: 2 }),
    );
    expect(forced.stdout).toContain('WARN  mode monitor, forced by PENGESA_MODE');
    expect(forced.stdout).toContain('rate limits: 2, memory store: counts are per instance');
    const blocking = await doctorWith(
      snapshot({ mode: 'block', hooks: [], callsWithoutContext: 0 }),
    );
    expect(blocking.stdout).toContain('ok    mode block');
    expect(blocking.code).toBe(0);
  });

  it('says when the process that wrote the status has stopped', async () => {
    const { stdout } = await doctorWith(snapshot({ pid: 2 ** 22 + 12345 }));
    expect(stdout).toMatch(/pid \d+ has stopped; last update/);
    expect(stdout).toContain('unless PENGESA_STATUS_FILE is set');
  });

  it('says which detectors run, and which one was switched off', async () => {
    const detectors = [
      { id: 'app.a', on: 'sql' as const, off: false },
      { id: 'app.b', on: 'request' as const, off: true },
    ];
    const { stdout } = await doctorWith(snapshot({ detectors }));
    expect(stdout).toContain('1 detector(s) of the app run.');
    expect(stdout).toMatch(/WARN .*switched off after failing 20 times in a row.*app\.b/);
    expect((await doctorWith(snapshot())).stdout).not.toContain('detector(s)');
  });
});
