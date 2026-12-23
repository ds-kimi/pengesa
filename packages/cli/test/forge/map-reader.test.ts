import { describe, expect, it } from 'vitest';
import { buildMap } from '../../src/forge/map/build.ts';
import type { ForgeMap } from '../../src/forge/map/types.ts';
import { json, project } from '../support/project.ts';

// Code and projects that the map once misread.
const CALL = "fetch('https://a.test')";

function mapOf(uses: string[], files: Record<string, string>): ForgeMap {
  const dependencies = Object.fromEntries(uses.map((name) => [name, '1.0.0']));
  return buildMap(project({ 'package.json': json({ dependencies }), ...files }), 'x');
}

const express = (code: string, files: Record<string, string> = {}): ForgeMap =>
  mapOf(['express', 'pg'], {
    'a.ts': `import express, { Router } from 'express';\nconst app = express();\n${code}`,
    ...files,
  });
const seen = ({ ways }: ForgeMap) =>
  ways.map(({ id, calls }) => id + (calls.length ? '!' : '')).sort();

describe('the reader', () => {
  it('knows functions with several type arguments, and names that are also words of the language', () => {
    const map = express(
      `import { get, query, type } from './lib'; import * as lib from './lib';
app.get('/1', () => query<A, B>('SELECT 1'));
app.get('/2', get);
app.get('/3', (q) => get(q));
app.get('/4', lib.get);
app.get('/5', () => type.of(1));
app.get('/6', (q) => { const r = q.a ?
    get(q) :
    null; });`,
      {
        'lib.ts': `import { Pool } from 'pg';
let first, second, pool = new Pool();
export const query = async <T, P = unknown>(sql: string): Promise<Map<string, T>> => { return pool.query(sql); };
const get = async () => ${CALL};
const type = { of: () => ${CALL} };
export { get, type };`,
      },
    );
    expect(seen(map)).toEqual([1, 2, 3, 4, 5, 6].map((n) => `GET /${n}!`));
  });

  it('knows a database behind a method that gives it', () => {
    const map = express(
      `import { Db } from './db'; app.get('/1', () => Db.get().user.findMany()); app.get('/2', () => Db.none().run());`,
      {
        'db.ts': `import { PrismaClient } from '@prisma/client';
export class Db { static i: PrismaClient; static get() { if (!Db.i) Db.i = new PrismaClient(); return Db.i; } static none() { return { run: 1 }; } }`,
      },
    );
    expect(seen(map)).toEqual(['GET /1!', 'GET /2']);
  });

  it('knows CommonJS handlers of Next.js, and an alias for the whole folder', () => {
    const map = mapOf(['next'], {
      'tsconfig.json': json({ compilerOptions: { baseUrl: '.', paths: { '@/*': ['*'] } } }),
      'lib/run.ts': `export const run = () => ${CALL};`,
      'app/a/route.js': `module.exports = { GET: () => ${CALL}, POST }; async function POST() { ${CALL}; }`,
      'app/b/route.ts': "import { run } from '@/lib/run';\nexport const GET = () => run();",
    });
    expect(seen(map)).toEqual(['GET /a!', 'GET /b!', 'POST /a!']);
  });
});

describe('a project that is not as it should be', () => {
  it.each([
    { paths: { '@/*': './src/*' } },
    { paths: { '@/*': null, b: [1, null] } },
    { paths: null, baseUrl: 3 },
  ])('is still read with %j in its tsconfig.json', (compilerOptions) => {
    const map = express(`import x from '@/x'; app.get('/a', () => ${CALL});`, {
      'tsconfig.json': json({ compilerOptions }),
    });
    expect(seen(map)).toEqual(['GET /a!']);
  });

  it('is read in no time when a function returns itself many times', () => {
    const map = express(`app.use('/a', f()); function f() { ${'return f();'.repeat(3000)} }`);
    expect(map.ways).toHaveLength(0);
  });
});
