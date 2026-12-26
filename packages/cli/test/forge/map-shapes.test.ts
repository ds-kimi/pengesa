import { chmodSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildMap } from '../../src/forge/map/build.ts';
import type { ForgeMap } from '../../src/forge/map/types.ts';
import { link } from '../support/link.ts';
import { json, project } from '../support/project.ts';

// Ways to write an app that once hid a route, its path, its calls or its checks.
const CALL = "fetch('https://a.test')";

function mapOf(uses: string[], files: Record<string, string>): ForgeMap {
  const dependencies = Object.fromEntries(uses.map((name) => [name, '1.0.0']));
  return buildMap(project({ 'package.json': json({ dependencies }), ...files }), 'x');
}

/** Each way in, with `!` when it reaches the call, then the checks seen. */
const seen = ({ ways }: ForgeMap) =>
  ways.map(({ id, calls, checks }) => [id + (calls.length ? '!' : ''), ...checks].join(' ')).sort();

describe('routers', () => {
  it('are found in a field, in a variable set later, and behind a function', () => {
    const map = mapOf(['express'], {
      'app.ts': `import express, { Router } from 'express';
import { UserRoutes } from './users';
class Server {
  app: express.Application;
  constructor() {
    this.app = express();
    this.app.use('/api', new UserRoutes().router);
    this.app.get('/health', () => ${CALL});
  }
}
const admin = () => {
  const router = Router();
  router.get('/stats', () => ${CALL});
  return router;
};
let late;
late = express();
late.use('/admin', admin());
late.use('/db', require('./made')({}));`,
      'users.ts': `import { Router } from 'express';
export class UserRoutes {
  public router = Router();
  private users = new Users();
  constructor() { this.init(); }
  init() { this.router.get('/users', this.users.list); }
}
class Users { list = async () => { await ${CALL}; } }`,
      'made.js': `const { Router } = require('express');
module.exports = (db) => {
  const router = new Router();
  router.get('/rows', () => ${CALL});
  return router;
};`,
    });
    expect(seen(map)).toEqual([
      'GET /admin/stats!',
      'GET /api/users!',
      'GET /db/rows!',
      'GET /health!',
    ]);
  });

  it('keep their prefix when they are made with `new`', () => {
    const hono = mapOf(['hono'], {
      'a.ts': `import { Hono } from 'hono';
const app = new Hono<{ Bindings: object }>();
const books = new Hono();
books.get('/:id', () => ${CALL}).delete(() => ${CALL});
app.route('/books', books);
const api = app.basePath('/api');
api.get('/x', () => ${CALL});
app.get('/y', () => ${CALL});`,
    });
    expect(seen(hono)).toEqual(['DELETE /books/:id!', 'GET /api/x!', 'GET /books/:id!', 'GET /y!']);
    const koa = mapOf(['koa', '@koa/router'], {
      'a.js': `const Koa = require('koa');
const Router = require('@koa/router');
const app = new Koa();
const router = new Router({ prefix: '/v1' });
const notes = new Router();
router.get('named', '/n/:id', async () => { ${CALL} });
notes.del('/:id', () => ${CALL});
router.use('/notes', requireUser, notes.routes(), notes.allowedMethods());
app.use(router.routes());`,
    });
    expect(seen(koa)).toEqual(['DELETE /v1/notes/:id! requireUser', 'GET /v1/n/:id!']);
  });

  it('are found in Fastify plugins, typed or wrapped, and handlers in options', () => {
    const map = mapOf(['fastify', 'fastify-plugin'], {
      'a.ts': `import Fastify from 'fastify';
import fp from 'fastify-plugin';
import plugin from './plugin';
const app = Fastify();
app.register(plugin, { prefix: '/p' });
app.register(import('./wrapped'), { prefix: '/w' });
app.get('/options', { handler: async () => ${CALL} });`,
      'plugin.ts': `import type { FastifyPluginAsync } from 'fastify';
const plugin: FastifyPluginAsync = async (app, _options): Promise<void> => {
  app.get('/typed', async () => ${CALL});
};
export default plugin;`,
      'wrapped.ts': `import fp from 'fastify-plugin';
export default fp(async (app) => { app.get('/y', async () => ${CALL}); });`,
    });
    expect(seen(map)).toEqual(['GET /options!', 'GET /p/typed!', 'GET /w/y!']);
  });

  it('are listed with a path that is not one plain text', () => {
    const map = mapOf(['express'], {
      'a.js': `const app = require('express')();
app.get('/v1' + '/a', () => ${CALL});
app.get(Paths.show, () => ${CALL});
app.get(['/b', OTHER], () => ${CALL});`,
    });
    expect(seen(map)).toEqual(['GET /(OTHER)!', 'GET /(Paths.show)!', 'GET /b!', 'GET /v1/a!']);
  });

  it('are read when only another package.json names the framework', () => {
    const map = mapOf(['express'], {
      'src/package.json': json({ type: 'module' }),
      'src/a.js': `import express from 'express';\nexpress().get('/a', () => ${CALL});`,
    });
    expect(seen(map)).toEqual(['GET /a!']);
  });
});

describe('checks', () => {
  it('count for the routes they are given with, and for no other', () => {
    const express = mapOf(['express'], {
      'a.js': `const app = require('express')();
app.get('/own', requireUser, (req, res) => ${CALL});
app.get('/list', [requireUser, log], (req, res) => ${CALL});
app.get('/public', (req, res) => ${CALL});`,
    });
    expect(seen(express)).toEqual([
      'GET /list! requireUser',
      'GET /own! requireUser',
      'GET /public!',
    ]);
    const fastify = mapOf(['fastify'], {
      'a.js': `const app = require('fastify')();
app.register(async (scope) => {
  scope.addHook('preHandler', scope.authenticate);
  scope.get('/me', async () => ${CALL});
});
app.route({ method: 'GET', url: '/one', preHandler: requireUser, handler: () => ${CALL} });
app.get('/two', { preHandler: requireUser }, () => ${CALL});
app.get('/public', () => ${CALL});`,
    });
    expect(seen(fastify)).toEqual([
      'GET /me! scope.authenticate',
      'GET /one! requireUser',
      'GET /public!',
      'GET /two! requireUser',
    ]);
  });
});

describe('Next.js', () => {
  it('finds the address and the code of every kind of file', () => {
    const page = 'export default function Page() {}';
    const map = mapOf(['next'], {
      'pages/reindex.tsx': `export async function getServerSideProps() { ${CALL}; }\n${page}`,
      'pages/apiary.tsx': `export const getStaticProps = async () => ${CALL};\n${page}`,
      'pages/old.tsx': `${page}\nPage.getInitialProps = async () => ${CALL};`,
      'pages/api/reindex.ts': `export default () => ${CALL};`,
      'app/_lib/route.ts': `export const GET = () => ${CALL};`,
      'app/p/[id]/opengraph-image.tsx': `export default async function Image() { ${CALL}; }`,
      'app/taken/route.ts': `const handlers = { GET: () => ${CALL} };\nexport const { GET } = handlers;`,
      'app/strict.ts': `'use strict';\n'use server';\nexport async function save() { ${CALL}; }`,
      'proxy.ts': `export function proxy() {}
export const config = { matcher: [{ source: '/x', has: [{ type: 'header', key: 'k' }] }, '/y'] };`,
    });
    expect(seen(map)).toEqual([
      'ANY /api/reindex!',
      'GET /apiary!',
      'GET /old!',
      'GET /p/:id/opengraph-image!',
      'GET /reindex!',
      'GET /taken!',
      'action save!',
    ]);
    expect(map.proxies[0]?.matcher).toEqual(['/x', '/y']);
  });

  it('is read in a workspace that declares it at the root only', () => {
    const map = mapOf(['next'], {
      'apps/web/next.config.mjs': '',
      'apps/web/app/api/a/route.ts': `export const GET = () => ${CALL};`,
    });
    expect(seen(map)).toEqual(['GET /api/a!']);
  });

  it('follows `exports` and `imports` of a package.json', () => {
    const lib = `export const run = () => ${CALL};`;
    const map = mapOf(['next'], {
      'package.json': json({
        dependencies: { next: '16.0.0' },
        imports: { '#db': { development: './db/dev.ts', default: './db/main.ts' } },
      }),
      'db/main.ts': lib,
      'packages/db/package.json': json({
        name: '@x/db',
        exports: { '.': './code/main.ts', './*': { import: './dist/*.js' } },
      }),
      'packages/db/code/main.ts': lib,
      'packages/db/src/users.ts': lib,
      'app/a/route.ts': "import { run } from '@x/db';\nexport const GET = () => run();",
      'app/b/route.ts': "import { run } from '@x/db/users';\nexport const GET = () => run();",
      'app/c/route.ts': "import { run } from '#db';\nexport const GET = () => run();",
    });
    expect(seen(map)).toEqual(['GET /a!', 'GET /b!', 'GET /c!']);
  });
});

describe('the reader', () => {
  it.each([
    ['one ` tick'],
    ["Don't {name && ("],
    ['a /* b'],
    ['<a href="https://x.test">it\'s</a>'],
  ])('does not lose the file after the text %s in a tag', (text) => {
    const close = text.endsWith('(') ? '<b/>)}' : '';
    const map = mapOf(['next'], {
      'app/page.tsx': `export default function Page() {
  return (
    <div>
      ${text}
      ${close}
    </div>
  );
}
export async function generateMetadata() { ${CALL}; }`,
    });
    expect(seen(map)).toEqual(['GET /!']);
    expect(map.blind.join(' ')).not.toContain('Read only in part');
  });

  it('follows fields, constructor parameters and the class above', () => {
    const map = mapOf(['express', 'pg'], {
      'a.ts': `import { Pool } from 'pg';
import express from 'express';
class Base<T extends { id: string }> { protected pool = new Pool(); find() { return this.pool.query('SELECT 1'); } }
class Users extends Base<{ id: string }> { one() { return this.find(); } two() { return super.find(); } }
class Late { constructor() { this.db = new Pool(); } run() { return this.db.query('SELECT 1'); } }
class Control { constructor(private readonly users: Users) {} show() { return this.users.one(); } }
const app = express();
app.get('/a', () => new Users().one());
app.get('/b', () => new Users().two());
app.get('/c', () => new Late().run());
app.get('/d', () => new Control(new Users()).show());
app.get('/e', () => new Users().find());`,
    });
    expect(seen(map)).toEqual(['GET /a!', 'GET /b!', 'GET /c!', 'GET /d!', 'GET /e!']);
  });

  it('says what it left out', () => {
    const root = project({
      'package.json': json({ dependencies: { express: '5.0.0', 'graphql-yoga': '5.0.0' } }),
      'a.js': `const app = require('express')();\napp.use('/hook', (req, res) => ${CALL});`,
      'broken.js': 'function f() { if (a) {',
      'elsewhere/b.js': '',
    });
    link(join(root, 'elsewhere'), join(root, 'linked'));
    link(join(root, 'nowhere'), join(root, 'dead.js'));
    chmodSync(join(root, 'elsewhere/b.js'), 0);
    const blind = buildMap(root, 'x').blind.join('\n');
    expect(blind).toContain('GraphQL Yoga');
    expect(blind).toContain('may reach a dangerous call: a.js:2.');
    expect(blind).toContain('does not understand: broken.js.');
    expect(blind).toMatch(/not read: .*linked/);
    expect(blind).not.toContain('dead.js');
    // Root reads every file, and Windows has no such mode.
    if (process.getuid?.()) expect(blind).toMatch(/not read: .*elsewhere\/b\.js/);
  });

  it('reads a file of many thousand lines in a time that grows with it', () => {
    const lines = (n: number) =>
      Array.from({ length: n }, (_, i) => `export const a${i} = f(${i});`).join('\n');
    const timed = (n: number) => {
      const started = performance.now();
      mapOf(['express'], { 'a.js': lines(n) });
      return performance.now() - started;
    };
    timed(1000);
    // Ten times the lines took a hundred times as long.
    expect(timed(10_000)).toBeLessThan(40 * Math.max(20, timed(1000)));
  });
});
