import { describe, expect, it } from 'vitest';
import { buildMap } from '../../src/forge/map/build.ts';
import type { ForgeMap } from '../../src/forge/map/types.ts';
import { json, project } from '../support/project.ts';

// Routes and calls that the map left out without a word.
const CALL = "fetch('https://a.test')";
const ROUTER = `const r = require('express').Router(); r.get('/z', () => ${CALL}); module.exports = r;`;

function mapOf(uses: string[], files: Record<string, string>): ForgeMap {
  const dependencies = Object.fromEntries(uses.map((name) => [name, '1.0.0']));
  return buildMap(project({ 'package.json': json({ dependencies }), ...files }), 'x');
}

const express = (code: string, files: Record<string, string> = {}): ForgeMap =>
  mapOf(['express', 'pg'], {
    'db.ts':
      "import { Pool } from 'pg'; export const db = new Pool(); export const getDb = async () => db;",
    'app.ts': `import express from 'express';\nimport { db, getDb } from './db';\nconst app = express();\n${code}`,
    ...files,
  });

const reaching = ({ ways }: ForgeMap) =>
  ways.filter(({ calls }) => calls.length).map(({ id }) => id);

describe('files with a name that is often not the app', () => {
  it('are read when the app imports them, and only then', () => {
    const map = express(
      `app.use('/a', require('./routes/public')); app.use('/b', require('./vendor/r'));
app.get('/c', (req) => require('./db.config').query('SELECT ' + req.query.c));`,
      {
        'routes/public/index.js': ROUTER,
        'vendor/r.js': ROUTER,
        'vendor/unused.js': "require('express')().get('/unused', () => eval('1'));",
        'db.config.js': "const { Pool } = require('pg'); module.exports = new Pool();",
      },
    );
    expect(reaching(map)).toEqual(['GET /a/z', 'GET /b/z', 'GET /c']);
    expect(map.ways).toHaveLength(3);
  });

  it('are routes in Next.js', () => {
    const route = `export const GET = () => ${CALL};`;
    const map = mapOf(['next'], {
      'next.config.js': "module.exports = { pageExtensions: ['page.tsx', 'api.ts'] };",
      'app/api/build/[id]/route.ts': route,
      'app/vendor/route.ts': route,
      'app/.well-known/x/route.ts': route,
      'app/star/route.ts': "export * from '../../lib/handlers';",
      'lib/handlers.ts': route,
      'pages/api/users.api.ts': `export default () => ${CALL};`,
    });
    expect(reaching(map)).toEqual([
      'GET /.well-known/x',
      'GET /api/build/:id',
      'ANY /api/users',
      'GET /star',
      'GET /vendor',
    ]);
  });
});

describe('a router', () => {
  it('is listed under every path it is mounted on', () => {
    const many = Array.from({ length: 14 }, (_, i) => `app.use('/m${i}', r);`).join('\n');
    const map = express(`const r = require('./r'); app.use(['/x', '/y'], r);\n${many}`, {
      'r.js': ROUTER,
    });
    expect(map.ways).toHaveLength(16);
  });

  it('that takes itself back ends, and says that paths are left out', () => {
    const all = Array.from({ length: 12 }, (_, i) => i);
    const made = all.map((i) => `const r${i} = express.Router(); r${i}.get('/z', () => ${CALL});`);
    const placed = all.flatMap((i) => all.map((j) => `r${i}.use('/${j}', r${j});`));
    const map = express([...made, ...placed].join('\n'));
    expect(map.blind.join('\n')).toContain('not every path is listed');
  });

  it('keeps its prefix and the checks before it through the ways CommonJS hands it on', () => {
    const map = express(
      `app.use(requireUser);
const r = express.Router(); require('./add')(r); app.use('/r', r);
app.use('/m', require('./both'));
class Users { constructor() { this.router = express.Router(); require('./add')(this.router); } }
app.use('/u', new Users().router);`,
      {
        'add.js': `module.exports = (to) => { to.get('/a', () => ${CALL}); };`,
        'both.js': `const r = module.exports = require('express').Router(); r.get('/b', () => ${CALL});`,
      },
    );
    expect(reaching(map)).toEqual(['GET /m/b', 'GET /r/a', 'GET /u/a']);
    expect(map.ways.map(({ checks }) => checks)).toEqual(Array(3).fill(['requireUser']));
  });

  it('is found behind koa-mount, a Hono factory and a Fastify route in a variable', () => {
    const koa = mapOf(['koa'], {
      'a.js': `const Koa = require('koa'); const Router = require('@koa/router'); const mount = require('koa-mount');
const app = new Koa(); const r = new Router(); r.get('/k', () => ${CALL}); app.use(mount('/v1', r.routes()));`,
    });
    const hono = mapOf(['hono'], {
      'a.ts': `import { createFactory } from 'hono/factory'; const app = createFactory().createApp(); app.get('/h', () => ${CALL});`,
    });
    const fastify = mapOf(['fastify'], {
      'a.js':
        "const app = require('fastify')(); const { show } = require('./show'); app.route(show);",
      'show.js': `const show = { method: 'GET', url: '/f', handler: () => ${CALL} }; module.exports = { show };`,
    });
    expect([koa, hono, fastify].flatMap(reaching)).toEqual(['GET /v1/k', 'GET /h', 'GET /f']);
  });
});

describe('a call', () => {
  it('is seen through brackets, another name, and a function that is handed over', () => {
    const map = express(`import { exec } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(exec);
app.get('/1', (req) => run('ls ' + req.query.x));
app.get('/2', async (req) => (await getDb()).query('SELECT ' + req.query.x));
app.get('/3', (req) => (db as any).query('SELECT ' + req.query.x));
app.get('/4', (req) => db['query']('SELECT ' + req.query.x));
app.get('/5', (req) => { const { query } = db; query('SELECT ' + req.query.x); });
(app as any).get('/6', () => ${CALL});
app.get('/7', () => typeof exec);`);
    expect(reaching(map)).toEqual([1, 2, 3, 4, 5, 6].map((n) => `GET /${n}`));
    expect(map.ways[0]?.calls[0]?.kind).toBe('shell');
  });

  it('is announced when a server without a framework makes it', () => {
    const map = express(`require('http').createServer((req, res) => ${CALL}).listen(1);`);
    expect(map.blind.join('\n')).toContain(
      'a server without a framework answers is not read: app.ts:4',
    );
  });
});

describe('what a detector writes for a route', () => {
  it('takes the rest of a path, and is absent when no detector can say it', () => {
    const paths = ['/a/*', '/b/*rest', '/c/:id', '/d/:id(\\\\d+)', '/e/:id?', '/f{/:id}'];
    const map = express(paths.map((path) => `app.get('${path}', () => 1);`).join('\n'));
    expect(map.ways.map(({ pattern }) => pattern)).toEqual([
      'GET /a/**',
      'GET /b/**',
      'GET /c/*',
      'GET /d/*',
      undefined,
      undefined,
    ]);
  });
});

it('broken code is read in a time that grows with it', () => {
  const timed = (n: number) => {
    const started = performance.now();
    mapOf(['express'], { 'a.js': 'const {'.repeat(n) });
    return performance.now() - started;
  };
  timed(2_000);
  // Every word read the rest of the file: four times the code took sixteen times as long.
  expect(timed(8_000)).toBeLessThan(10 * Math.max(20, timed(2_000)));
});
