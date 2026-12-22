import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildMap } from '../../src/forge/map/build.ts';
import type { ForgeMap, MapWay } from '../../src/forge/map/types.ts';
import { cli, json, project } from '../support/project.ts';
import type { Fixture } from './apps/fixture.ts';
import { NEXT } from './apps/next.ts';
import { EXPRESS, FASTIFY, HONO } from './apps/servers.ts';

/** A way in as the hand-written key of a fixture gives it. */
function asKey({ calls, checks }: MapWay): string[] {
  const list = calls.map(({ kind, call, built }) => `${kind} ${call}${built ? ' built' : ''}`);
  return [...list, ...checks.map((name) => `check ${name}`)].sort();
}

const mapOf = (files: Record<string, string>): ForgeMap => buildMap(project(files), 'x');

function found(map: ForgeMap): Record<string, string[]> {
  return Object.fromEntries(map.ways.map((way) => [way.id, asKey(way)]));
}

const sorted = ({ key }: Fixture) =>
  Object.fromEntries(Object.entries(key).map(([id, list]) => [id, [...list].sort()]));

describe('forge map, against hand-written keys', () => {
  it.each([
    ['Next.js', NEXT],
    ['Express', EXPRESS],
    ['Fastify', FASTIFY],
    ['Hono', HONO],
  ])('%s', (_, fixture) => {
    expect(found(mapOf(fixture.files))).toEqual(sorted(fixture));
  });
});

describe('forge map', () => {
  it('says how a call is reached, where it is, and what a detector writes for the route', () => {
    const map = mapOf(NEXT.files);
    const way = map.ways.find(({ id }) => id === 'GET /api/invoices/:id');
    expect(way?.pattern).toBe('GET /api/invoices/*');
    expect(way?.file).toBe('src/app/(shop)/api/invoices/[id]/route.ts');
    expect(way?.calls[0]).toMatchObject({
      via: ['findInvoice'],
      file: 'src/data/invoices.ts',
      line: 2,
    });
    expect(map.proxies).toEqual([
      {
        file: 'src/proxy.ts',
        matcher: ['/account/:path*', '/api/orders/:path*'],
        checks: ['auth'],
      },
    ]);
    const handed = map.ways.find(({ id }) => id === 'POST /api/auth/*');
    expect(handed?.answeredBy).toBe('some-auth');
    expect(map.blind.join(' ')).toContain('some-auth');
  });

  it('cuts the work into units that cover every way that reaches something', () => {
    const { units, ways } = mapOf(NEXT.files);
    const covered = units.flatMap((unit) => unit.ways);
    const wanted = ways.filter(({ calls, kind }) => calls.length || kind === 'action');
    expect(covered.sort()).toEqual(wanted.map(({ id }) => id).sort());
    for (const unit of units) expect(unit.files.length).toBeGreaterThan(0);
  });

  it('gives the same map for the same code', () => {
    expect(JSON.stringify(mapOf(EXPRESS.files))).toBe(JSON.stringify(mapOf(EXPRESS.files)));
  });

  it('knows a database behind a function, and a query text built a line above', () => {
    const { ways } = mapOf({
      'package.json': json({ dependencies: { next: '16.0.0', 'better-sqlite3': '12.0.0' } }),
      'lib/db.ts': `import Database from 'better-sqlite3';
const store: { db?: Database.Database } = {};
function open() {
  const db = new Database('x.db');
  db.exec('CREATE TABLE t (a)');
  return db;
}
export function db() {
  store.db ??= open();
  return store.db;
}
export function find(text: string) {
  const sql = \`SELECT a FROM t WHERE a = '\${text}'\`;
  return db().prepare(sql).all();
}`,
      'app/api/find/route.ts': `import { find } from '../../../lib/db';
export const GET = (request: Request) => Response.json(find(request.url));`,
    });
    expect(ways[0] && asKey(ways[0])).toContain('sql db.prepare built');
  });

  it('survives code it cannot read', () => {
    const files = {
      'package.json': '{ broken',
      'tsconfig.json': '{ "extends": "./tsconfig.json", ',
      'a.js': "const x = `${`${'",
      'b.ts': '}}}) export const { = ; class { function ( import { from',
      'c.ts': "import { c } from './c'; export { c }; export * from './c'; c.d();",
      'd.ts': 'const a = b; const b = a; a.query(); export default a;',
      'e.tsx': 'export default () => <a>{/* ` */}</a>;',
    };
    expect(mapOf(files).read.files).toBe(5);
  });

  it('leaves out dependencies, build output and tests, but not a route called tests or dist', () => {
    const route = "export const GET = () => fetch('https://a.test');";
    const { ways } = mapOf({
      'package.json': json({ dependencies: { next: '16.0.0' } }),
      'app/api/tests/route.ts': route,
      // Next.js answers it like any other folder.
      'app/api/dist/route.ts': route,
      'dist/app/api/built/route.ts': route,
      'packages/app/package.json': json({ dependencies: { next: '16.0.0' } }),
      'packages/app/dist/app/api/built/route.ts': route,
      'tests/app/route.ts': route,
      'node_modules/x/app/route.ts': route,
    });
    expect(ways.map(({ id }) => id)).toEqual(['GET /api/dist', 'GET /api/tests']);
  });
});

describe('pengesa forge map', () => {
  it('prints a summary and writes the map where git ignores it', async () => {
    const root = project(NEXT.files);
    const { code, stdout } = await cli(root, 'forge', 'map');
    expect(code).toBe(0);
    expect(stdout).toContain('shop · Next.js');
    expect(stdout).toContain('Look here first');
    expect(stdout).toContain('(text built from values)');
    expect(stdout).toContain('What this map does not see');
    expect(stdout.toLowerCase()).not.toContain('vulnerab');
    // The one query built from values, on a public route, comes before the rest.
    expect(stdout.indexOf('GET /api/search')).toBeLessThan(stdout.indexOf('action rename'));
    const map = JSON.parse(readFileSync(join(root, '.pengesa/forge/map.json'), 'utf8')) as ForgeMap;
    expect(map.schema).toBe(1);
    expect(readFileSync(join(root, '.pengesa/forge/.gitignore'), 'utf8')).toBe('*\n');
  });

  it('prints JSON, Markdown and everything on demand, and can write nothing', async () => {
    const root = project(EXPRESS.files);
    const asJson = await cli(root, 'forge', 'map', '--json', '--no-write');
    expect((JSON.parse(asJson.stdout) as ForgeMap).ways).toHaveLength(9);
    const page = await cli(root, 'forge', 'map', '--markdown', '--no-write');
    expect(page.stdout).toContain('| `GET /api/users/:id` | MongoDB |  | `routes/index.js:4` |');
    const all = await cli(root, 'forge', 'map', '--all', '--no-write');
    expect(all.stdout).toContain('Every way in');
    expect(existsSync(join(root, '.pengesa'))).toBe(false);
  });

  it('hands out units that together hold every way in that reaches something', async () => {
    const root = project(NEXT.files);
    const { units, ways } = buildMap(root, 'x');
    const list = await cli(root, 'forge', 'map', '--units');
    for (const { id } of units) expect(list.stdout).toContain(`    ${id}: `);
    const texts = await Promise.all(units.map(({ id }) => cli(root, 'forge', 'map', '--unit', id)));
    const printed = texts.map(({ stdout }) => stdout).join('\n');
    for (const { id, calls, file, line } of ways)
      if (calls.length) expect(printed).toContain(`    ${id}  ${file}:${line}\n`);
    expect(printed).toMatch(/findInvoice > .*src\/.*:\d+\n/);
    const wrong = await cli(root, 'forge', 'map', '--unit', 'unit-99');
    expect(wrong.code).toBe(1);
    expect(wrong.stderr).toContain('--units lists them');
  });

  it('explains itself, and fails outside an app', async () => {
    const root = project({ 'readme.txt': 'x' });
    expect((await cli(root, 'forge')).stdout).toContain('pengesa forge <map | check | report>');
    expect((await cli(root, 'forge', 'map', '--help')).stdout).toContain('--markdown');
    expect((await cli(root, 'forge', 'nope')).code).toBe(1);
    const outside = await cli(root, 'forge', 'map');
    expect(outside.code).toBe(1);
    expect(outside.stderr).toContain('no package.json');
    const broken = await cli(project({ 'package.json': '{' }), 'forge', 'map');
    expect(broken.stderr).toContain('is not valid JSON');
  });

  it('says what it does not read', async () => {
    const root = project({ 'package.json': json({ dependencies: { '@nestjs/core': '12.0.0' } }) });
    const { stdout } = await cli(root, 'forge', 'map', '--no-write');
    expect(stdout).toContain('none found');
    expect(stdout).toContain('NestJS');
  });
});
