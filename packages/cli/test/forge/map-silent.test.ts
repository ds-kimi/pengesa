import type * as fs from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { buildMap } from '../../src/forge/map/build.ts';
import type { ForgeMap } from '../../src/forge/map/types.ts';
import { json, project } from '../support/project.ts';

// A way in that is not listed has to be told, or the reader believes there is none.
const CALL = "fetch('https://a.test')";

// As Windows does it: a closed file passes `accessSync` and fails when it is read.
vi.mock('node:fs', async (original) => {
  const real = await original<typeof fs>();
  const closed = (path: unknown) => {
    if (/closed/.test(String(path))) throw new Error('EPERM: operation not permitted');
  };
  const guard = (call: (...args: never[]) => unknown) =>
    ((...args: never[]) => {
      closed(args[0]);
      return call(...args);
    }) as never;
  return {
    ...real,
    readFileSync: guard(real.readFileSync),
    readdirSync: guard(real.readdirSync),
  };
});

function mapOf(uses: string, files: Record<string, string>): ForgeMap {
  const manifest = json({ dependencies: { [uses]: '1.0.0' } });
  return buildMap(project({ 'package.json': manifest, ...files }), 'x');
}

const idsOf = ({ ways }: ForgeMap) => ways.map(({ id }) => id);
const told = (map: ForgeMap) => map.blind.join('\n');
const express = (code: string) =>
  `import express, { Router } from 'express'; const app = express();\n${code}`;

describe('what cannot be read', () => {
  it('is named, and the rest is read', () => {
    const map = mapOf('express', {
      'a.ts': express(`app.get('/a', () => ${CALL});`),
      'closed.ts': express(`app.get('/b', () => ${CALL});`),
      'src/closed/c.ts': express(`app.get('/c', () => ${CALL});`),
    });
    expect(idsOf(map)).toEqual(['GET /a']);
    expect(told(map)).toContain('could not be opened, not read: src/closed, closed.ts.');
  });

  it('is not a package.json that starts with a byte order mark', () => {
    const map = mapOf('x', {
      'package.json': `\uFEFF${json({ dependencies: { express: '1' } })}`,
      'a.ts': express(`app.get('/a', () => ${CALL});`),
    });
    expect(idsOf(map)).toEqual(['GET /a']);
  });

  it('is a folder of routes with a name that is left out, when nothing imports it', () => {
    const route = express(`app.get('/a', () => ${CALL});`);
    const map = mapOf('express', {
      'routes/public/a.ts': route,
      'routes/public/a.test.ts': route,
      'src/public/b.js': route,
    });
    expect(told(map)).toContain('as nothing imports it: routes/public/a.ts.');
  });
});

describe('a route', () => {
  it('may have a method that few use, and is then no query', () => {
    const map = mapOf('express', {
      'a.ts': express(`app.search('/s', () => ${CALL}); app.query('/q', () => ${CALL});
function save(db, mutex) { mutex.lock(); app.search(); db.query('SELECT 1', () => ${CALL}); }`),
    });
    expect(idsOf(map)).toEqual(['QUERY /q', 'SEARCH /s']);
  });

  it('of Next.js that hands on what a package gives is told, and a second icon is listed', () => {
    const map = mapOf('next', {
      'app/a/route.ts': `export * from '@acme/routes';`,
      'app/b/route.ts': `export const GET = () => ${CALL};`,
      'app/icon1.tsx': `export default () => ${CALL};`,
    });
    expect(idsOf(map)).toEqual(['GET /b', 'page /icon1'].map((id) => id.replace('page', 'GET')));
    expect(told(map)).toContain('in which no handler was found: app/a/route.ts.');
  });

  it('may be answered by what loads its parameter', () => {
    const map = mapOf('express', {
      'a.ts': express(`app.param('id', async (req, res, next, id) => { await ${CALL}; next(); });`),
    });
    expect(told(map)).toContain('some of it may reach a dangerous call: a.ts:2.');
  });
});

describe('a server without a framework', () => {
  it.each([
    ['a named function', `http.createServer(answer);`],
    ['options first', `https.createServer({ key }, (req, res) => ${CALL});`],
    ['a listener', `const s = http.createServer(); s.on('request', answer);`],
    ['a listener on the spot', `http.createServer().on('request', answer);`],
    ['a class', `new http.Server(answer);`],
    ['a Worker', `export default { async fetch(request, env) { return ${CALL}; } };`],
    ['a Worker with a name', `const worker = { fetch: answer }; export default worker;`],
  ])('is told: %s', (_, code) => {
    const head = `import http from 'node:http'; import https from 'node:https'; function answer(req, res) { ${CALL}; }\n`;
    expect(told(mapOf('pg', { 'a.ts': head + code }))).toContain('is not read: a.ts:2.');
  });

  it.each([
    ['a framework', `http.createServer(app);`],
    ['a framework with options', `http.createServer({ key }, app);`],
    ['a page of a browser', `page.on('request', (req) => ${CALL});`],
    ['a Worker of a framework', `export default { fetch: app.fetch };`],
    [
      'a Worker that asks one',
      `export default { fetch(req, env) { return app.fetch(req, env); } };`,
    ],
  ])('is not: %s', (_, code) => {
    const head = `import http from 'node:http'; import { Hono } from 'hono'; const app = new Hono(); const page = open();\n`;
    expect(told(mapOf('hono', { 'a.ts': head + code }))).not.toContain('a.ts:2');
  });
});
