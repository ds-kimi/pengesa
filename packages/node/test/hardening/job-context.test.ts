import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { guard, guardJob, untrusted } from '../../src/index.ts';
import { param, startApp, type TestApp } from '../support/app.ts';
import type { Handler } from '../support/server.ts';
import { ATTACK, BLOCK } from './support.ts';

// Round 7: a job started from a request used to run in that request's
// context for as long as the process lived, with its allow list, its cap
// on marked values and its client's address. And without install() the
// job helpers did nothing and said nothing.

const db = guard(new Database(':memory:'));
db.exec(`
  CREATE TABLE users (name TEXT);
  CREATE TABLE events (actor TEXT, secret TEXT);
  INSERT INTO events VALUES ('ann', 'ann-1'), ('bob', 'bob-1');
`);
const names = () => db.prepare('SELECT name FROM users').all() as { name: string }[];
const eventsOf = (name: string) =>
  db.prepare(`SELECT * FROM events WHERE actor = '${name}'`).all() as unknown[];

const outcomes: unknown[] = [];
const digest = guardJob('digest', () => {
  try {
    for (const r of untrusted(names())) eventsOf(r.name);
    outcomes.push('ran');
  } catch (error) {
    outcomes.push((error as { code?: string }).code);
  }
});

let timer: NodeJS.Timeout | undefined;
const later: unknown[] = [];
const routes: Record<string, Handler> = {
  // Allow-listed for sqli.sink, and the first route to be hit: it starts
  // the scheduler on first use.
  '/admin/sql-console': (_req, res) => {
    timer ??= setInterval(digest, 5);
    res.end('ok');
  },
  // Starts a job once its response is sent, with the request's value.
  '/after': (req, res) => {
    res.end('ok');
    setImmediate(guardJob('after', () => later.push(eventsOf(param(req.url, 'name')).length)));
  },
};

let app: TestApp;
const SKIP_CONSOLE = [{ path: '/admin/sql-console', rules: ['sqli.sink'] }];
beforeAll(async () => {
  app = await startApp({ ...BLOCK, allow: SKIP_CONSOLE }, routes);
});
afterAll(async () => {
  clearInterval(timer);
  await app.server.close();
});
beforeEach(() => {
  db.exec('DELETE FROM users');
  app.events.length = 0;
  outcomes.length = 0;
});

const until = async (done: () => boolean) => {
  while (!done()) await new Promise((resolve) => setTimeout(resolve, 5));
};

describe('round 7: a job has a context of its own', () => {
  it('prod-x-114 a scheduler started by an allow-listed request blocks as JOB /digest', async () => {
    await app.get('/admin/sql-console');
    await until(() => outcomes.length >= 3);
    db.prepare('INSERT INTO users VALUES (?)').run(ATTACK);
    await until(() => outcomes.includes('PENGESA_BLOCKED'));
    expect(app.events[0]?.request).toEqual({ method: 'JOB', path: '/digest' });
    expect(app.events[0]?.findings[0]).toMatchObject({ ruleId: 'sqli.sink', source: 'stored' });
  });

  it('prod-x-115 marks are not shared across runs: the 80th run still checks its rows', () => {
    const insert = db.prepare('INSERT INTO users VALUES (?)');
    for (let i = 0; i < 30; i++) insert.run(`user ${i}`);
    for (let run = 0; run < 79; run++) {
      db.exec(`UPDATE users SET name = name || '.${run}'`);
      digest();
    }
    insert.run(ATTACK);
    digest();
    expect(outcomes.at(-1)).toBe('PENGESA_BLOCKED');
    expect(app.events.map((e) => e.findings[0]?.ruleId)).toEqual(['sqli.sink']);
  });

  it('a job started after its request was answered does not see that request', async () => {
    await app.get(`/after?name=${encodeURIComponent(ATTACK)}`);
    await until(() => later.length > 0);
    expect(later).toEqual([2]);
    expect(app.events).toEqual([]);
  });

  it('prod-x-116 without install(), one line on stderr and nothing else', () => {
    const child = join(import.meta.dirname, '..', 'support', 'no-install-child.ts');
    const { NODE_ENV: _runner, ...env } = process.env;
    const run = spawnSync(process.execPath, [child], { env, encoding: 'utf8' });
    // The injection runs unchecked (two rows), and that is said once.
    expect(run.stdout).toBe('[2,1,1]');
    expect(run.stderr).toBe(
      '[pengesa] guardJob/untrusted called but pengesa is not installed in this process: ' +
        'nothing is checked. Call install() or start with --import.\n',
    );
  }, 10_000);
});
