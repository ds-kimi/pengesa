import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SecurityEvent } from '@pengesa/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { guard, hookReport, install, startupLine } from '../src/index.ts';
import { fakeApp } from './support/fake-pg.ts';
import { startServer, type TestServer } from './support/server.ts';

const app = fakeApp();
const empty = mkdtempSync(join(tmpdir(), 'pengesa-empty-'));
const events: SecurityEvent[] = [];
const lines: string[] = [];
let server: TestServer;

beforeAll(async () => {
  const runtime = install(
    {},
    {
      root: empty,
      log: (line) => lines.push(line),
      sinks: [{ name: 'test', write: (event) => void events.push(event) }],
    },
  );
  lines.push(startupLine(runtime));
  const db = guard(new app.pg.Pool());
  server = await startServer(async (req, res) => {
    const name = new URL(req.url ?? '/', 'http://x').searchParams.get('name') ?? '';
    res.end(JSON.stringify(await db.query(`SELECT * FROM users WHERE name = '${name}'`)));
  });
});

afterAll(async () => {
  await server.close();
  rmSync(app.root, { recursive: true, force: true });
  rmSync(empty, { recursive: true, force: true });
});

describe('monitor mode (the default)', () => {
  it('reports an injection and lets the query run', async () => {
    const res = await fetch(`${server.url}/?name=${encodeURIComponent("x' OR '1'='1")}`);
    expect(res.status).toBe(200);
    expect(app.pg.Client.sent).toHaveLength(1);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'flag',
      mode: 'monitor',
      findings: [{ ruleId: 'sqli.sink', level: 'preview', action: 'flag' }],
    });
  });

  it('keeps the request layer synchronous when it has nothing to decide', () => {
    let order = '';
    const probe = new http.Server(() => {
      order += 'handler ';
    });
    probe.emit('request', { headers: {}, method: 'GET', url: '/' }, { headersSent: false });
    order += 'after';
    expect(order).toBe('handler after');
  });
});

describe('a driver that is not on disk', () => {
  it('is reported as such, with the way out', () => {
    const pg = hookReport().hooks.find((h) => h.name === 'pg');
    expect(pg?.status).toBe('not-on-disk');
    expect(lines[0]).toContain('mode monitor');
    expect(lines[0]).toContain(
      'pg, mysql2, mysql, better-sqlite3, sqlite3, postgres, mongodb, @libsql/client, @neondatabase/serverless: not on disk: bundled or not installed; use guard()',
    );
  });

  it('shows guard() as active once a query went through it', () => {
    expect(lines[1]).toContain('http.dispatch: installed, not yet seen');
    expect(startupLine(install())).toMatch(/guard:pg: active \(\d+ calls seen\)/);
  });
});
