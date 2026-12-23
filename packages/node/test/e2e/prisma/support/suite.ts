import type { SqlDialect } from '@pengesa/core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { hookReport } from '../../../../src/index.ts';
import { ATTACK, AWKWARD } from '../../../support/probe.ts';
import { type PrismaApp, startPrismaApp } from './app.ts';
import { sendAttack, sqlAttacks } from './attacks.ts';
import { ADMIN, CONFUSED } from './filters.ts';
import { type Installed, installPrisma, SEED, type Target } from './target.ts';
import { ORDINARY, RAW_WAYS } from './ways.ts';

const DIALECT = { sqlite: 'sqlite', postgresql: 'postgres', mysql: 'mysql' } as const;

/** Opens the database: a container, or no `url` for a file in the folder of the application. */
export type Open = () => Promise<{ url: string; stop(): void }>;

/**
 * The bar for one version of Prisma on one database: every raw function is
 * checked, and an application sees no difference otherwise.
 */
export function prismaSuite(target: Target, open: Open): void {
  const dialect: SqlDialect = DIALECT[target.provider];
  const mark = dialect === 'postgres' ? '$1' : '?';
  let installed: Installed;
  let app: PrismaApp;
  let stop = () => {};

  beforeAll(async () => {
    const db = await open();
    stop = db.stop;
    installed = await installPrisma(target);
    const url = db.url || `file:${installed.root}/app.db`;
    const rules = { 'sqli.sink': 'block', 'nosqli.sink': 'block' } as const;
    app = await startPrismaApp(installed, url, { mode: 'block', rules });
    for (const sql of SEED) await app.plain.$executeRawUnsafe(sql);
  }, 300_000);

  afterAll(async () => {
    await app?.close();
    stop();
    installed?.remove();
  });

  it.each(Object.keys(RAW_WAYS))('stops the attacks of the corpus through %s', async (way) => {
    const attacks = sqlAttacks(dialect);
    expect(attacks.length).toBeGreaterThan(5);
    for (const attack of attacks) {
      app.sent.length = 0;
      app.next.on = app.guarded;
      app.next.work = async (db) => RAW_WAYS[way]?.(db, installed.Prisma, attack.sql);
      const status = await sendAttack(app.server.url, attack, {});
      expect([attack.id, status, app.next.outcome]).toMatchObject([
        attack.id,
        403,
        { code: 'PENGESA_BLOCKED' },
      ]);
      expect(app.sent.filter((sql) => sql === attack.sql)).toEqual([]);
    }
  });

  it.each(Object.keys(ORDINARY))('changes nothing in %s', async (name) => {
    for (const value of ['ada', ATTACK, ...AWKWARD]) {
      const outcomes: unknown[] = [];
      app.next.work = async (db) => ORDINARY[name]?.(db, installed.Prisma, value, mark);
      for (const on of [app.plain, app.guarded]) {
        app.next.on = on;
        app.reported.length = 0;
        const res = await fetch(`${app.server.url}/?v=${encodeURIComponent(value)}`);
        expect([value, res.status, app.reported]).toEqual([value, 200, []]);
        outcomes.push(app.next.outcome);
      }
      expect(outcomes[1]).toEqual(outcomes[0]);
    }
  });

  it.each(['a bound value', 'a template', 'a template in pieces', 'a write', 'a write in text'])(
    'reads the text that Prisma sends for %s, once',
    async (name) => {
      app.next.on = app.guarded;
      app.next.work = async (db) => ORDINARY[name]?.(db, installed.Prisma, 'ada', mark);
      app.sent.length = 0;
      app.shown.length = 0;
      await fetch(`${app.server.url}/?v=ada`);
      await expect.poll(() => app.sent.length).toBe(1);
      expect(app.shown).toEqual(app.sent);
    },
  );

  const post = (body: unknown) =>
    fetch(app.server.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it.each(Object.keys(CONFUSED))(
    'refuses an object where a text was expected: %s',
    async (name) => {
      const [work, body] = CONFUSED[name] as (typeof CONFUSED)[string];
      app.next.on = app.guarded;
      app.next.work = (db) => work(db, body);
      app.reported.length = 0;
      app.sent.length = 0;
      expect((await post(body)).status).toBe(403);
      expect(app.next.outcome).toMatchObject({ code: 'PENGESA_BLOCKED' });
      expect(app.reported).toEqual(['nosqli.sink']);
      expect(app.sent.filter((sql) => /users|posts/i.test(sql))).toEqual([]);
    },
  );

  it('says nothing of a few hundred requests of an administration', async () => {
    app.reported.length = 0;
    for (const [work, body] of [...ADMIN, ...ADMIN, ...ADMIN]) {
      const outcomes: unknown[] = [];
      app.next.work = (db) => work(db, body);
      for (const on of [app.plain, app.guarded]) {
        app.next.on = on;
        expect((await post(body)).status).toBe(200);
        outcomes.push(app.next.outcome);
      }
      expect(outcomes[1]).toEqual(outcomes[0]);
      expect(outcomes[1]).toHaveProperty('value');
    }
    expect(app.reported).toEqual([]);
  });

  it('names no line: Prisma sends a query when it is awaited, wherever that is', () => {
    expect(app.lines).toEqual([]);
  });

  it('says that the hook is active, with no internal error', () => {
    const hook = hookReport().hooks.find(({ name }) => name === 'guard:prisma');
    expect(hook?.status).toBe('active');
    expect(app.errors).toEqual([]);
  });
}
