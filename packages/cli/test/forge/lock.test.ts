import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cli, json, project } from '../support/project.ts';
import { cases, checkIn, OWNER, PENGESA } from './check/app.ts';

const LOCK = 'pengesa/map.lock.json';
const ROUTE = 'app/api/invoices/[id]/route.ts';
const CODE = `import { pool } from '../../../../lib/db';
import { requireUser } from '../../../../lib/session';
export async function GET(request: Request) {
  const user = await requireUser(request);
  const id = new URL(request.url).searchParams.get('id');
  const { rows } = await pool.query('SELECT * FROM invoices WHERE id = $1 AND owner_id = $2', [id, user.id]);
  return Response.json(rows);
}
`;
const APP: Record<string, string> = {
  ...PENGESA,
  'package.json': json({ name: 'shop', type: 'module', dependencies: { next: '16.0.0', pg: '8' } }),
  'lib/db.ts': "import { Pool } from 'pg';\nexport const pool = new Pool();\n",
  'lib/session.ts': 'export async function requireUser(r: Request) { return { id: "1" }; }\n',
  [ROUTE]: CODE,
  'app/api/health/route.ts': 'export function GET() { return new Response("ok"); }\n',
};

async function locked(more: Record<string, string> = {}): Promise<string> {
  const root = project({ ...APP, ...more });
  expect((await cli(root, 'forge', 'map', '--lock')).code).toBe(0);
  return root;
}

interface Change {
  id: string;
  kind: string;
  what: string[];
  detectors: string[];
}

async function changed(root: string): Promise<Change[]> {
  const { stdout, stderr } = await cli(root, 'forge', 'map', '--changed', '--json');
  if (!stdout) throw new Error(stderr);
  return (JSON.parse(stdout) as { changes: Change[] }).changes;
}

const edit = (root: string, file: string, text: string) => writeFileSync(join(root, file), text);

describe('pengesa/map.lock.json', () => {
  it('holds signatures and no source, for the ways in that reach something', async () => {
    const root = await locked();
    const text = readFileSync(join(root, LOCK), 'utf8');
    expect(JSON.parse(text)).toEqual({
      schema: 1,
      ways: {
        'GET /api/invoices/:id': {
          calls: [expect.stringMatching(/^sql pool\.query [0-9a-f]{12}$/)],
          checks: ['requireUser'],
        },
      },
    });
    expect(text).not.toMatch(/SELECT|owner_id|route\.ts/);
    expect(await changed(root)).toEqual([]);
  });

  it('is written only when asked', async () => {
    const root = project(APP);
    await cli(root, 'forge', 'map');
    expect(() => readFileSync(join(root, LOCK))).toThrow();
    const without = await cli(root, 'forge', 'map', '--changed');
    expect([without.code, without.stderr]).toEqual([
      1,
      expect.stringContaining('Run pengesa forge map --lock once'),
    ]);
  });

  it('does not change when code is formatted, commented or moved', async () => {
    const root = await locked();
    const formatted = CODE.replace(/\n {2}/g, '\n\t\t')
      .replace(
        "pool.query('SELECT * FROM invoices WHERE id = $1 AND owner_id = $2', [id, user.id])",
        'pool.query(\n// the invoice\n"SELECT * FROM invoices WHERE id = $1 AND owner_id = $2",\n[\nid,\nuser.id,\n],\n)',
      )
      .replace('export async', '/* moved down */\n\n\nexport async');
    edit(root, ROUTE, formatted);
    expect(await changed(root)).toEqual([]);
    // A file no route goes through.
    edit(
      root,
      'lib/invoices.ts',
      "import { pool } from './db';\nexport const find = (id: string) => pool.query('SELECT 1', [id]);\n",
    );
    expect(await changed(root)).toEqual([]);
  });

  it.each<[string, string, string, string]>([
    [
      'a new query',
      'return Response',
      "await pool.query('DELETE FROM x');\nreturn Response",
      'new call: sql pool.query',
    ],
    ['another query', ' AND owner_id = $2', '', 'given something else: sql pool.query'],
    [
      'a value from elsewhere',
      ".searchParams.get('id')",
      '.hash',
      'given something else: sql pool.query',
    ],
    [
      'a call of another kind',
      'return Response',
      "await fetch('https://a.test');\nreturn Response",
      'new call: outbound fetch',
    ],
    [
      'a check that is gone',
      'await requireUser(request)',
      "{ id: '1' }",
      'check gone: requireUser',
    ],
  ])('changes with %s', async (_, from, to, what) => {
    const root = await locked();
    edit(root, ROUTE, CODE.replace(from, to));
    const found = await changed(root);
    expect(found).toMatchObject([{ id: 'GET /api/invoices/:id', kind: 'changed', detectors: [] }]);
    expect(found[0]?.what).toContain(what);
  });

  it('does not change with the semicolons and the brackets of another formatter', async () => {
    const before = `import { pool } from '../../../../lib/db';
let last: string;
const ids = [1, 2].map(id => id + 1);
export async function GET(request: Request) {
  let user: string;
  return Response.json(await pool.query('SELECT 1', ids.map(id => id * 2)));
}
`;
    const root = await locked({ [ROUTE]: before });
    edit(root, ROUTE, before.replaceAll(';\n', '\n').replaceAll('id =>', '(id) =>'));
    expect(await changed(root)).toEqual([]);
  });

  it('sees a query given to a function of the app that runs them all', async () => {
    const wrapper = `import { pool } from './db';
export const query = (text: string, values?: unknown[]) => pool.query(text, values);
`;
    const route = `import { query } from '../../../../lib/query';
export const GET = async () => Response.json(await query('SELECT name FROM products'));
`;
    const root = await locked({ 'lib/query.ts': wrapper, [ROUTE]: route });
    edit(root, ROUTE, route.replace('SELECT name', 'SELECT price'));
    expect(await changed(root)).toMatchObject([{ what: ['given something else: query()'] }]);
  });

  it.each([
    ['a constant', "export const FIND = 'SELECT name FROM products';", 'FIND'],
    ['a member', "export const Q = { other: 'x', find: `SELECT name FROM products` };", 'Q.find'],
  ])('sees a query text that is %s of another file', async (_, text, name) => {
    const route = `import { pool } from '../../../../lib/db';
import { ${name.split('.')[0]} } from '../../../../lib/texts';
export const GET = async () => Response.json(await pool.query(${name}));
`;
    const root = await locked({ 'lib/texts.ts': text, [ROUTE]: route });
    edit(root, 'lib/texts.ts', text.replace("'x'", "'y'"));
    expect(await changed(root)).toEqual([]);
    edit(root, 'lib/texts.ts', text.replace('SELECT name', 'SELECT price'));
    expect(await changed(root)).toMatchObject([{ what: ['given something else: sql pool.query'] }]);
  });

  it('sees what is added to a query after its first line', async () => {
    const route = `import { pool } from '../../../../lib/db';
export async function GET(request: Request) {
  let where = 'owner_id = $1';
  const parts = ['SELECT * FROM t WHERE'];
  if (request.url) where += ' AND open';
  parts.push('id > 0 AND');
  return Response.json(await pool.query(parts.join(' ') + where, [1]));
}
`;
    const root = await locked({ [ROUTE]: route });
    for (const [from, to] of [
      ["' AND open'", 'request.url'],
      ["'id > 0 AND'", 'request.url'],
    ] as const) {
      edit(root, ROUTE, route.replace(from, to));
      expect(await changed(root)).toMatchObject([
        { what: ['given something else: sql pool.query'] },
      ]);
    }
  });

  it('sees every step of a query builder, and what is set on a filter line by line', async () => {
    const route = `import { db } from '../../../../lib/db';
import { OPEN } from '../../../../lib/filters';
export async function GET(request: Request) {
  const where: any = { id: 1 };
  where.owner = request.headers.get('x-user');
  Object.assign(where, { live: true });
  await db.update(invoices).set({ seen: true }).where(eq(invoices.owner, 1));
  return Response.json(await db.invoice.findMany({ where, and: OPEN }));
}
`;
    const files = {
      [ROUTE]: route,
      'lib/db.ts':
        "import { drizzle } from 'drizzle-orm/node-postgres';\nexport const db = drizzle('x');\n",
      'lib/filters.ts': 'export const OPEN = { open: true, mine: true };\n',
    };
    const root = await locked(files);
    for (const [file, gone] of [
      [ROUTE, "  where.owner = request.headers.get('x-user');\n"],
      [ROUTE, '  Object.assign(where, { live: true });\n'],
      [ROUTE, '.where(eq(invoices.owner, 1))'],
      ['lib/filters.ts', ', mine: true'],
    ] as const) {
      edit(root, file, files[file].replace(gone, ''));
      expect(await changed(root), gone).toMatchObject([{ kind: 'changed' }]);
      edit(root, file, files[file]);
    }
    expect(await changed(root)).toEqual([]);
  });

  it('does not take every edit of a handler for a change of what wraps it', async () => {
    const lib = `import { pool } from './db';
export const signedIn = (run: () => unknown) => async () => {
  await pool.query('SELECT * FROM sessions');
  return run();
};
`;
    const route = `import { signedIn } from '../../../../lib/signed-in';
export const GET = signedIn(async () => { return new Response('hello'); });
`;
    const root = await locked({ 'lib/signed-in.ts': lib, [ROUTE]: route });
    edit(root, ROUTE, route.replace('hello', 'good morning'));
    expect(await changed(root)).toEqual([]);
  });

  it('asks once about code that many ways in share', async () => {
    const session = (sql: string) => `import { pool } from './db';
export async function requireUser(r: Request) { return (await pool.query('${sql}')).rows[0]; }
`;
    const routes = Array.from({ length: 9 }, (_, i) => [
      `app/api/r${i}/route.ts`,
      `import { requireUser } from '../../../lib/session';
export async function GET(r: Request) { await requireUser(r); return fetch('https://a.test/${i}'); }
`,
    ]);
    const root = await locked({
      ...Object.fromEntries(routes),
      'lib/session.ts': session('SELECT * FROM users'),
    });
    expect(await changed(root)).toEqual([]);
    edit(root, 'lib/session.ts', session('SELECT * FROM people'));
    expect(await changed(root)).toMatchObject([
      { id: 'shared code', kind: 'changed', what: ['given something else: sql pool.query'] },
    ]);
    const answer = ['--none', 'shared code', '--reason', 'the table was renamed'];
    expect((await cli(root, 'forge', 'map', ...answer)).code).toBe(0);
    expect(await changed(root)).toEqual([]);
  });

  it('asks nothing when a call goes away or a check is added', async () => {
    const root = await locked();
    edit(root, ROUTE, CODE.replace(/const \{ rows \}.*\n/, 'const rows = 1;\n'));
    expect(await changed(root)).toEqual([]);
  });

  it('reads a lock that an editor saved with a mark in front', async () => {
    const root = await locked();
    edit(root, LOCK, String.fromCharCode(0xfeff) + readFileSync(join(root, LOCK), 'utf8'));
    expect(await changed(root)).toEqual([]);
  });

  it('says how to repair a lock it cannot read', async () => {
    const root = await locked();
    for (const broken of ['<<<<<<< HEAD', '{}', '{"schema":1,"ways":{"a":{}}}', 'null']) {
      edit(root, LOCK, broken);
      const { code, stderr } = await cli(root, 'forge', 'map', '--changed');
      expect([code, stderr]).toEqual([1, expect.stringContaining('Restore it from git')]);
    }
  });
});

describe('forge check --changed', () => {
  const GIFT = 'app/api/gifts/route.ts';
  const NEW = CODE.replaceAll('../../../../', '../../../').replace('GET', 'POST');
  const ID = 'POST /api/gifts';

  it('fails until a new way in has an answer, which holds until it changes', async () => {
    const root = await locked({ 'app/api/gifts/readme.md': '' });
    edit(root, GIFT, NEW);
    const open = await checkIn(root, '--changed');
    expect(open.code).toBe(1);
    expect(open.json.changes).toMatchObject([{ id: ID, answered: false, detectors: [] }]);
    const text = await cli(root, 'forge', 'check', '--changed');
    expect(text.stdout).toContain(`pengesa forge map --none "${ID}" --reason "..."`);

    const answer = ['forge', 'map', '--none', ID];
    expect((await cli(root, ...answer)).stderr).toContain('--none needs --reason');
    expect((await cli(root, 'forge', 'map', '--none', 'GET /x', '--reason', 'a')).code).toBe(1);
    expect((await cli(root, ...answer, '--reason', 'filters on the owner')).code).toBe(0);
    expect(await checkIn(root, '--changed')).toMatchObject({ code: 0, ok: true });
    expect(readFileSync(join(root, LOCK), 'utf8')).toContain('"none": "filters on the owner"');

    // Taking the base again keeps the reason; a change asks again.
    await cli(root, 'forge', 'map', '--lock');
    expect(readFileSync(join(root, LOCK), 'utf8')).toContain('"none": "filters on the owner"');
    edit(root, GIFT, NEW.replace(' AND owner_id = $2', ''));
    expect((await checkIn(root, '--changed')).code).toBe(1);
    const base = await cli(root, 'forge', 'map', '--lock');
    expect(base.stdout).toContain(`without an answer:\n    ${ID}`);
    expect(readFileSync(join(root, LOCK), 'utf8')).not.toContain('none');
  });

  it('proves the detectors that watch a changed route, and no other', async () => {
    const other = OWNER.replace('app.invoice-owner', 'app.other').replace('/invoices/:id', '/else');
    const root = await locked({
      'pengesa/detectors/invoice-owner.ts': OWNER,
      'pengesa/detectors/invoice-owner.cases.ts': cases('invoice-owner'),
      'pengesa/detectors/other.ts': other,
    });
    expect(await checkIn(root, '--changed')).toMatchObject({ code: 0, verdicts: {} });
    edit(root, ROUTE, CODE.replace(' AND owner_id = $2', ''));
    const found = await checkIn(root, '--changed');
    expect(found.json.changes).toMatchObject([
      { id: 'GET /api/invoices/:id', answered: true, detectors: ['app.invoice-owner'] },
    ]);
    expect(found).toMatchObject({ code: 0, verdicts: { 'app.invoice-owner': 'proved' } });

    // A new base does not call a watched route unanswered.
    const lock = readFileSync(join(root, LOCK), 'utf8');
    expect((await cli(root, 'forge', 'map', '--lock')).stdout).not.toContain('without an answer');
    edit(root, LOCK, lock);

    // Deleting the detector opens the question again.
    rmSync(join(root, 'pengesa/detectors/invoice-owner.ts'));
    expect((await checkIn(root, '--changed')).code).toBe(1);
  });

  it('does not take a detector without routes for an answer', async () => {
    const root = await locked({
      'pengesa/detectors/invoice-owner.ts': OWNER.replace(/ {2}routes: .*\n/, ''),
      'pengesa/detectors/invoice-owner.cases.ts': cases('invoice-owner'),
    });
    edit(root, ROUTE, CODE.replace(' AND owner_id = $2', ''));
    expect(await checkIn(root, '--changed')).toMatchObject({
      code: 1,
      json: { changes: [{ detectors: [] }] },
    });
  });
});

it('forge check --changed shows a detector that does not load, whatever changed', async () => {
  const root = await locked({
    'pengesa/detectors/a.ts': "import x from 'pg';\nexport default x;\n",
  });
  const found = await checkIn(root, '--changed');
  expect(found).toMatchObject({ code: 1, verdicts: { 'pengesa/detectors/a.ts': 'rejected' } });
});
