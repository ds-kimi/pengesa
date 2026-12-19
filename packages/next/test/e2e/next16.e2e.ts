import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  dockerAvailable,
  type Postgres,
  startPostgres,
} from '../../../../tests/support/postgres.ts';
import { type BuiltApp, buildApp } from './support/app.ts';
import { type NextServer, startNext } from './support/server.ts';

// The whole path on a real stack: Next 16 (`next start`, `cacheComponents`
// on), the `pg` driver, a real Postgres, and the package installed from its
// tarball. One build is run in block mode, in monitor mode and with the
// `PENGESA_MODE=off` kill switch.

const SEED = `
  CREATE TABLE users (id serial PRIMARY KEY, name text NOT NULL);
  INSERT INTO users (name) VALUES ('alice'), ('bob'), ('zz-secret-admin'), ('O''Brien');
`;
const ATTACK = "x' OR '1'='1";
const ALL_USERS = ['alice', 'bob', 'zz-secret-admin', "O'Brien"];

interface Status {
  report: { hooks: Array<{ name: string; status: string }>; callsWithoutContext: number };
  lastAction: number | null;
}

const hasDocker = dockerAvailable();
if (!hasDocker) {
  console.warn(
    'SKIPPED: the Next 16 end-to-end test needs Docker for Postgres, and it is not running',
  );
}

let app: BuiltApp | undefined;
let db: Postgres | undefined;

async function names(response: Response): Promise<string[]> {
  return ((await response.json()) as Array<{ name: string }>).map((user) => user.name);
}

function usersUrl(server: NextServer, name: string, extra = ''): string {
  return `${server.url}/api/users?name=${encodeURIComponent(name)}${extra}`;
}

/** Posts the form of `/act` the way a browser without JavaScript does. */
async function submitAction(server: NextServer, name: string): Promise<Response> {
  const html = await (await fetch(`${server.url}/act`)).text();
  const field = /\$ACTION_ID_[0-9a-f]+/.exec(html)?.[0];
  if (!field) throw new Error('no server action field in the page');
  const form = new FormData();
  form.set(field, '');
  form.set('name', name);
  return fetch(`${server.url}/act`, {
    method: 'POST',
    body: form,
    headers: { origin: server.url },
  });
}

async function status(server: NextServer): Promise<Status> {
  return (await (await fetch(`${server.url}/api/status`)).json()) as Status;
}

function start(env: Record<string, string>): Promise<NextServer> {
  if (!app || !db) throw new Error('fixture not built');
  return startNext(app.dir, { DATABASE_URL: db.url, ...env });
}

describe.skipIf(!hasDocker)('Next 16 with pg', () => {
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
      const before = server.events().length;
      const attacked = await (
        await fetch(`${server.url}/users?name=${encodeURIComponent(ATTACK)}`)
      ).text();
      expect(attacked).not.toContain('user:');
      const event = server.events()[before] as { type: string; request: { path: string } };
      expect(event).toMatchObject({ type: 'block', request: { path: '/users' } });
    });

    it('lets the same input through when the query is parameterised', async () => {
      const response = await fetch(usersUrl(server, ATTACK, '&safe=1'));
      expect(response.status).toBe(200);
      expect(await names(response)).toEqual([]);
      expect(await names(await fetch(usersUrl(server, "O'Brien", '&safe=1')))).toEqual(["O'Brien"]);
    });

    it('lets awkward but harmless input through the vulnerable query', async () => {
      const before = server.events().length;
      for (const name of ['Anne Marie', 'DROP TABLE users; -- or 1=1', 'a /* b */ c', '100% "x"']) {
        const response = await fetch(usersUrl(server, name));
        expect(response.status).toBe(200);
        expect(await names(response)).toEqual([]);
      }
      expect(server.events()).toHaveLength(before);
    });

    it('logs each block as one event, with the rule and where the value came from', () => {
      const blocks = server.events() as Array<{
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
      expect(server.events()).toHaveLength(1);
      expect(server.events()[0]).toMatchObject({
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
