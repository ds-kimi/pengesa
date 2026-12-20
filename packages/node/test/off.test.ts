import { rmSync } from 'node:fs';
import http from 'node:http';
import { afterAll, describe, expect, it } from 'vitest';
import { currentContext, guard, guardJob, hookReport, install, untrusted } from '../src/index.ts';
import { fakeApp } from './support/fake-pg.ts';
import { startServer } from './support/server.ts';

const app = fakeApp();
const emitBefore = http.Server.prototype.emit;
const queryBefore = app.pg.Client.prototype.query;
const lines: string[] = [];

install(
  { mode: 'block', rules: { 'sqli.sink': 'block' } },
  { root: app.root, env: { PENGESA_MODE: 'off' }, log: (line) => lines.push(line) },
);

afterAll(() => rmSync(app.root, { recursive: true, force: true }));

describe('PENGESA_MODE=off', () => {
  it('hooks nothing at all', () => {
    expect(http.Server.prototype.emit).toBe(emitBefore);
    expect(app.pg.Client.prototype.query).toBe(queryBefore);
    expect(hookReport().hooks).toEqual([]);
    expect(lines).toEqual(['[pengesa] mode off (forced by PENGESA_MODE)']);
  });

  it('lets an injection through a guarded pool, with no context and no event', async () => {
    const db = guard(new app.pg.Pool());
    expect(Object.hasOwn(db, 'query')).toBe(false);
    let seen: unknown = 'unset';
    const server = await startServer(async (req, res) => {
      seen = currentContext();
      const name = new URL(req.url ?? '/', 'http://x').searchParams.get('name') ?? '';
      res.end(JSON.stringify(await db.query(`SELECT 1 WHERE name = '${name}'`)));
    });
    const res = await fetch(`${server.url}/?name=${encodeURIComponent("x' OR '1'='1")}`);
    await server.close();
    expect(res.status).toBe(200);
    expect(seen).toBeUndefined();
    expect(app.pg.Client.sent).toHaveLength(1);
  });

  it('runs a guarded job as it is, with no context, and untrusted() returns its value', () => {
    const value = { name: "x' OR '1'='1" };
    expect(guardJob('job', () => [currentContext(), untrusted(value)])()).toEqual([
      undefined,
      value,
    ]);
  });
});
