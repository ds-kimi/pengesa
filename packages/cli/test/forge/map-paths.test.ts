import { describe, expect, it } from 'vitest';
import { buildMap } from '../../src/forge/map/build.ts';
import type { ForgeMap } from '../../src/forge/map/types.ts';
import { json, project } from '../support/project.ts';

// Prefixes that the map lost, and routes it left out, without a word.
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
const fastify = (code: string, files: Record<string, string> = {}): ForgeMap =>
  mapOf(['fastify'], {
    'a.ts': `import Fastify from 'fastify';\nconst app = Fastify();\n${code}`,
    ...files,
  });

const seen = ({ ways }: ForgeMap) =>
  ways.map(({ id, calls }) => id + (calls.length ? '!' : '')).sort();

describe('a prefix', () => {
  it('is kept in a plugin whose parameter has the name of the app', () => {
    const map = fastify(`app.register(async (app) => {
  app.get('/x', async () => ${CALL});
  app.register(async (app) => { app.get('/y', async () => ${CALL}); }, { prefix: '/b' });
}, { prefix: '/a' });`);
    expect(seen(map)).toEqual(['GET /a/b/y!', 'GET /a/x!']);
  });

  it('is kept when a function that makes a router holds another one', () => {
    const map = express(`const outer = () => {
  const inner = () => { const r = Router(); r.get('/i', () => ${CALL}); return r; };
  const r = Router(); r.get('/o', () => ${CALL}); r.use('/in', inner()); return r;
};
app.use('/out', outer());`);
    expect(seen(map)).toEqual(['GET /out/in/i!', 'GET /out/o!']);
  });

  it('is kept through a function without a body, a getter, an awaited import and a list', () => {
    const file = `import { Router } from 'express'; const r = Router(); r.get('/z', () => ${CALL}); export default r;`;
    const map = express(
      `class S { get router() { const r = Router(); r.get('/g', () => ${CALL}); return r; } }
app.use('/s', new S().router);
app.use('/ai', (await import('./r')).default);
app.use('/list', [requireUser, listed]);
const listed = Router(); listed.get('/l', () => ${CALL});
const API = '/api', cfg = { base: '/cfg' };
app.use(API, listed); app.use(cfg.base, listed);
const short = (to) => to.get('/short', () => ${CALL}); short(app);`,
      { 'r.ts': file },
    );
    expect(seen(map)).toEqual([
      'GET /ai/z!',
      'GET /api/l!',
      'GET /cfg/l!',
      'GET /list/l!',
      'GET /s/g!',
      'GET /short!',
    ]);
  });

  it('is kept in options that have a name, and after basePath()', () => {
    const plugin = fastify(`const opts = { prefix: '/p' };
app.register(async (s) => s.get('/x', () => ${CALL}), opts);
const url = '/u'; app.route({ method: 'GET', url, handler: () => ${CALL} });`);
    expect(seen(plugin)).toEqual(['GET /(url)!', 'GET /p/x!']);
    const hono = mapOf(['hono'], {
      'a.ts': `import { Hono } from 'hono';
const made = () => new Hono().get('/m', () => ${CALL});
const routes = new Hono().basePath('/api').route('/b', made());
class Api extends Hono {} const api = new Api(); api.get('/own', ...handlers);`,
    });
    expect(seen(hono)).toEqual(['GET /api/b/m!', 'GET /own']);
    const koa = mapOf(['@koa/router'], {
      'a.js': `const Router = require('@koa/router'); const r = Router({ prefix: '/k' }); r.get('/x', () => ${CALL});`,
    });
    expect(seen(koa)).toEqual(['GET /k/x!']);
  });

  it('is found for a router in a choice, and in the modules of TypeScript', () => {
    const map = express(
      `const r = process.env.A ? Router() : express.Router(); r.get('/c', () => ${CALL}); app.use('/r', r);
import users = require('./users'); app.use('/u', users);`,
      {
        'users.ts': `import express = require('express');
const r = express.Router(); r.get('/x', () => ${CALL}); export = r;`,
      },
    );
    expect(seen(map)).toEqual(['GET /r/c!', 'GET /u/x!']);
  });
});

describe('what the map says it left out', () => {
  const blind = (map: ForgeMap) => map.blind.join('\n');

  it('names routes that no text spells out, and routers nothing mounts', () => {
    const map = express(`for (const m of ['get', 'post']) app[m]('/x', () => 1);
const list = [Router()]; const r = Router(); r.get('/z', () => 1); list.forEach((each) => app.use(each));`);
    expect(blind(map)).toContain('that is not written there: a.ts:3.');
    expect(blind(map)).toContain('may lack a prefix: a.ts:4.');
    const routes = fastify(
      `const all = [{ method: 'GET', url: '/x', handler: h }]; all.forEach((one) => app.route(one));`,
    );
    expect(blind(routes)).toContain('that is not written there: a.ts:3.');
  });

  it('names imports without a file, what adds addresses, and calls of the Next.js proxy', () => {
    const map = mapOf(['next'], {
      'next.config.js': "module.exports = { basePath: '/docs' };",
      'proxy.ts': `export function proxy() { ${CALL}; }`,
      'types.d.ts': '',
      'app/a/route.ts': `import './a.css'; import type { T } from '../../types';
import { gone } from '@/gone'; export const GET = () => gone();`,
      'app/b/route.ts': "import { away } from './away'; export const GET = () => away();",
      'app/c/route.ts':
        "import '../c.css'; import type { T } from '../../types'; export const GET = () => 1;",
    });
    expect(blind(map)).toContain(
      'what is behind them is not read: app/a/route.ts, app/b/route.ts.',
    );
    expect(blind(map)).toContain('are not listed: next.config.js.');
    expect(blind(map)).toContain('may reach a dangerous call: proxy.ts:1.');
  });

  it('says nothing of it for an app that is written out', () => {
    const map = express(`const r = Router(); r.get('/z', () => 1); app.use('/r', r);
const cache = new Map(); function f(store, key) { store[key]('/x', () => 1); }`);
    expect(map.blind).toHaveLength(1);
  });
});
