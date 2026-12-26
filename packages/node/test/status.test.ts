import { execFileSync } from 'node:child_process';
import fs, { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { install } from '../src/index.ts';
import type { StatusSnapshot } from '../src/internal.ts';
import { statusFileFor, statusTarget } from '../src/runtime/status-file.ts';
import { startServer } from './support/server.ts';

// Read through the function as it was before `install()` hooks `fs`, so the
// test itself makes no call through the hook.
const readFileSync = fs.readFileSync;
const dir = mkdtempSync(join(tmpdir(), 'pengesa-status-'));
const file = join(dir, 'nested', 'status.json');
afterAll(() => rmSync(dir, { recursive: true, force: true }));

install({ mode: 'monitor', trustProxy: 1 }, { log: false, status: file, root: dir });

const read = () => JSON.parse(readFileSync(file, 'utf8')) as StatusSnapshot;

async function until(check: () => boolean): Promise<void> {
  for (let waited = 0; waited < 5000 && !check(); waited += 50)
    await new Promise((resolve) => setTimeout(resolve, 50));
}

describe('status file for pengesa doctor', () => {
  it('is written at install with the config and the hooks in place', () => {
    const status = read();
    expect(status).toMatchObject({
      schema: 1,
      pid: process.pid,
      mode: 'monitor',
      trustProxy: 1,
      store: 'memory',
    });
    expect(status.config).toEqual({ mode: 'monitor', trustProxy: 1 });
    expect(status.hooks.find((h) => h.name === 'http.dispatch')?.status).toBe('installed');
    expect(status.hooks.find((h) => h.name === 'fs')?.status).toBe('installed');
  });

  it('follows real calls through the hooks', async () => {
    const server = await startServer((_req, res) => {
      res.end('ok');
    });
    await fetch(server.url, { headers: { 'x-forwarded-for': '203.0.113.9' } });
    await server.close();
    await until(() => read().requests.seen > 0);
    const status = read();
    expect(status.hooks.find((h) => h.name === 'http.dispatch')).toMatchObject({
      status: 'active',
    });
    expect(status.requests).toEqual({ seen: 1, forwarded: 1 });
  }, 10_000);

  it('is written again after another process had it open', async () => {
    const server = await startServer((_req, res) => void res.end('ok'));
    const before = read().requests.seen;
    // Windows replaces no file that is open.
    const reader = fs.openSync(file, 'r');
    await fetch(server.url);
    await new Promise((resolve) => setTimeout(resolve, 2500));
    fs.closeSync(reader);
    await server.close();
    await until(() => read().requests.seen > before);
    expect(read().requests.seen).toBe(before + 1);
  }, 15_000);

  it('is off by default under a test runner and in production', () => {
    expect(statusTarget(undefined, dir)).toBeUndefined();
    expect(statusTarget(false, dir)).toBeUndefined();
    expect(statusFileFor(dir)).toBe(statusFileFor(`${dir}/.`));
    expect(existsSync(statusFileFor(dir))).toBe(false);
  });

  it.runIf(process.platform === 'win32')('is one file for a folder of Windows, c: or C:', () => {
    expect(statusFileFor(dir.toLowerCase())).toBe(statusFileFor(dir.toUpperCase()));
  });

  it('is written without passing through the fs hook', () => {
    const child = join(import.meta.dirname, 'support', 'status-child.ts');
    const { NODE_ENV: _runner, ...env } = process.env;
    const out = execFileSync(process.execPath, [child, join(dir, 'child.json')], {
      env,
      encoding: 'utf8',
    });
    const { before, after, seen } = JSON.parse(out) as {
      before: number;
      after: number;
      seen: number;
    };
    expect(seen).toBe(7);
    expect(after).toBe(before);
  }, 10_000);
});
