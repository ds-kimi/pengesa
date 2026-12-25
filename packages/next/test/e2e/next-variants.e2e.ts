import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Postgres,
  postgresAvailable,
  startPostgres,
} from '../../../../tests/support/postgres.ts';
import { type BuildOptions, type BuiltApp, buildApp } from './support/app.ts';
import {
  ALL_USERS,
  ATTACK,
  names,
  postJson,
  SEED,
  status,
  submitAction,
  usersUrl,
} from './support/requests.ts';
import { type NextServer, startNext } from './support/server.ts';

// The same fixture built the other ways a user's app is built: Next 16 with
// `cacheComponents` off, and Next 15 with its middleware on the Edge
// runtime. Each build is run with the HTTP server hooked, and without, as on
// a platform where it cannot be: there only the wrappers and the
// proxy/middleware see requests.

// Turbopack writes a map beside each file it builds, and webpack, which Next 15
// uses, does not: without one an event names no line.
const VARIANTS: Array<{ name: string; options: BuildOptions; at?: string }> = [
  {
    name: 'Next 16, cacheComponents off',
    options: { env: { FIXTURE_CACHE: 'off' } },
    at: 'lib/db.ts:22',
  },
  { name: 'Next 15, Edge middleware', options: { overlay: 'next15', without: ['proxy.ts'] } },
];

const hasPostgres = postgresAvailable();
if (!hasPostgres) console.warn('SKIPPED: the Next variant tests need Docker or a local Postgres');

let db: Postgres | undefined;
beforeAll(async () => {
  if (hasPostgres) db = await startPostgres(SEED);
});
afterAll(() => db?.stop());

for (const variant of VARIANTS) {
  describe.skipIf(!hasPostgres)(variant.name, () => {
    let app: BuiltApp | undefined;
    const start = (env: Record<string, string>) => {
      if (!app || !db) throw new Error('fixture not built');
      return startNext(app.dir, { DATABASE_URL: db.url, FIXTURE_MODE: 'block', ...env });
    };
    beforeAll(() => {
      app = buildApp('next16', variant.options);
    });
    afterAll(() => app?.remove());

    it('builds with no Node API warning for the Edge bundle', () => {
      expect(app?.buildLog).not.toMatch(/not supported in the Edge Runtime/i);
      expect(app?.buildLog).not.toMatch(/Node\.js (?:API|module)/);
      // The check means something only if the proxy or middleware was built.
      expect(app?.buildLog).toMatch(/Middleware|Proxy/);
    });

    describe('HTTP server hooked', () => {
      let server: NextServer;
      beforeAll(async () => {
        server = await start({});
      });
      afterAll(() => server?.stop());

      it('serves the app, the proxy logic included', async () => {
        expect(await names(await fetch(usersUrl(server, 'alice')))).toEqual(['alice']);
        expect((await fetch(`${server.url}/from-proxy`)).status).toBe(200);
      });

      it('stops an injection in a route handler, a server component and a server action', async () => {
        expect((await fetch(usersUrl(server, ATTACK))).status).toBe(403);
        const page = await (
          await fetch(`${server.url}/users?name=${encodeURIComponent(ATTACK)}`)
        ).text();
        expect(page).not.toContain('user:');
        expect((await submitAction(server, ATTACK, '/guarded')).status).toBe(403);
        expect(
          (await postJson(server, '/api/guarded', { name: ATTACK }, '203.0.113.1')).status,
        ).toBe(403);
        expect(server.sinkEvents().map((event) => event.type)).toEqual([
          'block',
          'block',
          'block',
          'block',
        ]);
        const found = server.sinkEvents().flatMap((event) => event.findings as { at?: string }[]);
        expect(found.map(({ at }) => at)).toEqual(Array(4).fill(variant.at));
      });
    });

    describe('HTTP server not hooked', () => {
      let server: NextServer;
      beforeAll(async () => {
        server = await start({ FIXTURE_DISPATCH: 'off' });
      });
      afterAll(() => server?.stop());

      it('runs the request layer in the proxy or middleware', async () => {
        expect((await fetch(`${server.url}/.env`)).status).toBe(403);
        expect(await (await fetch(`${server.url}/from-proxy`)).text()).toMatch(/^from /);
      });

      it('guardRoute starts the context: the sink block becomes a 403', async () => {
        const send = (name: string) => postJson(server, '/api/guarded', { name }, '203.0.113.2');
        expect(await names(await send('bob'))).toEqual(['bob']);
        expect((await send(ATTACK)).status).toBe(403);
      });

      it('guardAction checks the sinks against the arguments', async () => {
        expect((await submitAction(server, 'alice', '/guarded')).status).toBe(200);
        expect((await status(server)).lastAction).toBe(1);
        expect((await submitAction(server, ATTACK, '/guarded')).status).not.toBe(200);
        expect((await status(server)).lastAction).toBe(1);
      });

      it('reported both sink blocks, with the value found in the request', () => {
        const blocks = server.sinkEvents() as Array<{
          type: string;
          findings: Array<{ source: string }>;
        }>;
        expect(blocks.map((event) => [event.type, event.findings[0]?.source])).toEqual([
          ['block', 'body'],
          ['block', 'body'],
        ]);
      });

      it('does not see a route that is not wrapped, and says so', async () => {
        const before = (await status(server)).report.callsWithoutContext;
        expect(await names(await fetch(usersUrl(server, ATTACK)))).toEqual(ALL_USERS);
        expect((await status(server)).report.callsWithoutContext).toBeGreaterThan(before);
      });
    });
  });
}
