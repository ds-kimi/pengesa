import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Postgres,
  postgresAvailable,
  startPostgres,
} from '../../../../tests/support/postgres.ts';
import { type BuiltApp, buildApp } from './support/app.ts';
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

// The whole path on a real stack: Next 16 (`next start`, `cacheComponents`
// on), the `pg` driver, a real Postgres, and the package installed from its
// tarball. One build is run in block mode, in monitor mode and with the
// `PENGESA_MODE=off` kill switch.

const hasPostgres = postgresAvailable();
if (!hasPostgres) {
  console.warn(
    'SKIPPED: the Next 16 end-to-end test needs Docker or a local Postgres, and there is neither',
  );
}

let app: BuiltApp | undefined;
let db: Postgres | undefined;

/** `x-middleware-subrequest` at the depth where a vulnerable Next skips its middleware. */
const SKIP = Array(5).fill('middleware').join(':');

/** Makes `next/package.json` of the built app say `version`; returns the undo. */
function pretendNextVersion(dir: string, version: string): () => void {
  const path = join(dir, 'node_modules', 'next', 'package.json');
  const original = readFileSync(path, 'utf8');
  writeFileSync(path, JSON.stringify({ ...JSON.parse(original), version }));
  return () => writeFileSync(path, original);
}

function start(env: Record<string, string>): Promise<NextServer> {
  if (!app || !db) throw new Error('fixture not built');
  return startNext(app.dir, { DATABASE_URL: db.url, ...env });
}

describe.skipIf(!hasPostgres)('Next 16 with pg', () => {
  beforeAll(async () => {
    db = await startPostgres(SEED);
    app = buildApp('next16');
  });

  afterAll(() => {
    db?.stop();
    app?.remove();
  });

  describe('block mode', () => {
    let server: NextServer;
    beforeAll(async () => {
      server = await start({ FIXTURE_MODE: 'block' });
    });
    afterAll(() => server?.stop());

    it('says at startup what is hooked, without claiming it works yet', () => {
      expect(server.output()).toContain('[pengesa] mode block');
      expect(server.output()).toContain('pg: installed, not yet seen');
    });

    it('serves ordinary requests', async () => {
      expect(await names(await fetch(usersUrl(server, 'alice')))).toEqual(['alice']);
    });

    it('blocks an injection in a route handler, through the automatic hook', async () => {
      const response = await fetch(usersUrl(server, ATTACK));
      expect(response.status).toBe(403);
      expect(await response.text()).not.toContain('zz-secret-admin');
    });

    it('blocks an injection in a route handler, through guard()', async () => {
      expect((await fetch(usersUrl(server, ATTACK, '&via=guard'))).status).toBe(403);
    });

    it('blocks an injection that arrives in a JSON body', async () => {
      const response = await fetch(`${server.url}/api/users`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: ATTACK }),
      });
      expect(response.status).toBe(403);
    });

    it('blocks an injection in a server action', async () => {
      expect((await submitAction(server, 'bob')).status).toBe(200);
      expect((await status(server)).lastAction).toBe(1);
      expect((await submitAction(server, ATTACK)).status).toBe(403);
      expect((await status(server)).lastAction).toBe(1);
    });

    it('blocks an injection in a server component: no row reaches the page', async () => {
      const benign = await (await fetch(`${server.url}/users?name=bob`)).text();
      expect(benign).toContain('user:bob');
      const before = server.sinkEvents().length;
      const attacked = await (
        await fetch(`${server.url}/users?name=${encodeURIComponent(ATTACK)}`)
      ).text();
      expect(attacked).not.toContain('user:');
      const event = server.sinkEvents()[before] as { type: string; request: { path: string } };
      expect(event).toMatchObject({ type: 'block', request: { path: '/users' } });
    });

    it('lets the same input through when the query is parameterised', async () => {
      const response = await fetch(usersUrl(server, ATTACK, '&safe=1'));
      expect(response.status).toBe(200);
      expect(await names(response)).toEqual([]);
      expect(await names(await fetch(usersUrl(server, "O'Brien", '&safe=1')))).toEqual(["O'Brien"]);
    });

    it('lets awkward but harmless input through the vulnerable query', async () => {
      const before = server.sinkEvents().length;
      for (const name of ['Anne Marie', 'DROP TABLE users; -- or 1=1', 'a /* b */ c', '100% "x"']) {
        const response = await fetch(usersUrl(server, name));
        expect(response.status).toBe(200);
        expect(await names(response)).toEqual([]);
      }
      expect(server.sinkEvents()).toHaveLength(before);
    });

    it('logs each block as one event, with the rule and where the value came from', () => {
      const blocks = server.sinkEvents() as Array<{
        type: string;
        findings: Array<{ ruleId: string; source: string; key: string }>;
      }>;
      expect(blocks).toHaveLength(5);
      for (const event of blocks) {
        expect(event.type).toBe('block');
        expect(event.findings[0]?.ruleId).toBe('sqli.sink');
      }
      expect(blocks.map((event) => event.findings[0]?.source)).toEqual([
        'query',
        'query',
        'body',
        'body',
        'query',
      ]);
    });

    it('reports hooks as active now that calls went through them', async () => {
      const { report } = await status(server);
      const byName = Object.fromEntries(report.hooks.map((hook) => [hook.name, hook.status]));
      expect(byName).toMatchObject({
        'http.dispatch': 'active',
        pg: 'active',
        'guard:pg': 'active',
        'net.connect': 'active',
        fs: 'active',
      });
      expect(report.callsWithoutContext).toBe(0);
    });

    it('left the data untouched', async () => {
      const response = await fetch(usersUrl(server, 'zz-secret-admin', '&safe=1'));
      expect(await names(response)).toEqual(['zz-secret-admin']);
    });

    it('lets the CVE-2025-29927 header through on a version that fixed it', async () => {
      const response = await fetch(`${server.url}/`, {
        headers: { 'x-middleware-subrequest': SKIP },
      });
      expect(response.status).toBe(200);
    });

    it('refuses an internal header of Next at dispatch, before any middleware', async () => {
      const response = await fetch(`${server.url}/`, { headers: { 'x-middleware-invoke': '1' } });
      expect(response.status).toBe(403);
      const last = server.events().at(-1) as { findings: Array<{ ruleId: string }> };
      expect(last.findings[0]?.ruleId).toBe('protocol.internal-header');
    });

    it('answers a blocked browser with a page and an API client with JSON', async () => {
      const page = await fetch(`${server.url}/.env`, { headers: { accept: 'text/html' } });
      expect(page.status).toBe(403);
      expect(await page.text()).toContain('<h1>403 Forbidden</h1>');
      const api = await fetch(usersUrl(server, ATTACK));
      expect(await api.json()).toEqual({ error: 'forbidden', code: 'PENGESA_BLOCKED' });
    });

    it("composes the proxy with the app's own proxy logic", async () => {
      expect(await (await fetch(`${server.url}/from-proxy`)).text()).toBe('from proxy');
      expect((await fetch(`${server.url}/`)).status).toBe(200);
    });

    it('guardRoute: validates, then the sink check stops what fits the schema', async () => {
      const send = (body: unknown) => postJson(server, '/api/guarded', body, '198.51.100.1');
      expect(await names(await send({ name: 'bob' }))).toEqual(['bob']);
      expect((await send({ name: 42 })).status).toBe(400);
      expect((await send({ name: ATTACK })).status).toBe(403);
    });

    it('guardRoute: limits calls per client address', async () => {
      const statuses: number[] = [];
      for (let i = 0; i < 4; i++)
        statuses.push(
          (await postJson(server, '/api/guarded', { name: 'bob' }, '198.51.100.2')).status,
        );
      expect(statuses).toEqual([200, 200, 200, 429]);
      const other = await postJson(server, '/api/guarded', { name: 'bob' }, '198.51.100.3');
      expect(other.status).toBe(200);
    });

    it('guardAction: runs a valid form and stops an injection at the sink', async () => {
      expect((await submitAction(server, 'alice', '/guarded')).status).toBe(200);
      expect((await status(server)).lastAction).toBe(1);
      expect((await submitAction(server, ATTACK, '/guarded')).status).toBe(403);
      expect((await status(server)).lastAction).toBe(1);
    });
  });

  describe('a version of Next vulnerable to CVE-2025-29927', () => {
    // The installed version is what the CVE rules are chosen by. Rewriting
    // it in the built app is the only way to run that choice against a real
    // server without installing a vulnerable Next.
    let server: NextServer;
    let restore: () => void;
    beforeAll(async () => {
      restore = pretendNextVersion(app?.dir ?? '', '15.2.2');
      server = await start({ FIXTURE_MODE: 'block' });
    });
    afterAll(async () => {
      await server?.stop();
      restore?.();
    });

    it('refuses the header at dispatch, before any middleware runs', async () => {
      const response = await fetch(`${server.url}/`, {
        headers: { 'x-middleware-subrequest': SKIP },
      });
      expect(response.status).toBe(403);
      expect(server.events()[0]).toMatchObject({
        type: 'block',
        findings: [{ ruleId: 'cve.2025-29927', source: 'header' }],
      });
    });

    it('lets the single level through that Next sends to itself', async () => {
      const response = await fetch(`${server.url}/`, {
        headers: { 'x-middleware-subrequest': 'middleware' },
      });
      expect(response.status).toBe(200);
    });
  });

  describe('monitor mode', () => {
    let server: NextServer;
    beforeAll(async () => {
      server = await start({ FIXTURE_MODE: 'monitor' });
    });
    afterAll(() => server?.stop());

    it('logs the injection and lets it through', async () => {
      const response = await fetch(usersUrl(server, ATTACK));
      expect(response.status).toBe(200);
      expect(await names(response)).toEqual(ALL_USERS);
      expect(server.sinkEvents()).toHaveLength(1);
      expect(server.sinkEvents()[0]).toMatchObject({
        type: 'flag',
        mode: 'monitor',
        findings: [{ ruleId: 'sqli.sink', level: 'preview', action: 'flag' }],
      });
    });
  });

  describe('PENGESA_MODE=off', () => {
    let server: NextServer;
    beforeAll(async () => {
      server = await start({ FIXTURE_MODE: 'block', PENGESA_MODE: 'off' });
    });
    afterAll(() => server?.stop());

    it('disables everything, whatever the configuration says', async () => {
      const response = await fetch(usersUrl(server, ATTACK));
      expect(response.status).toBe(200);
      expect(await names(response)).toEqual(ALL_USERS);
      expect(server.events()).toEqual([]);
      expect(server.output()).toContain('[pengesa] mode off (forced by PENGESA_MODE)');
      expect((await status(server)).report.hooks).toEqual([]);
    });
  });
});
