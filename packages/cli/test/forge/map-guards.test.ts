import { describe, expect, it } from 'vitest';
import { buildMap } from '../../src/forge/map/build.ts';
import { json, project } from '../support/project.ts';

// What the map says is checked has to be checked: a way in with a check that
// is not there leaves the list to look at first.
const CALL = "fetch('https://a.test')";

function checksOf(uses: string, files: Record<string, string>): Record<string, string[]> {
  const manifest = json({ dependencies: { [uses]: '1.0.0' } });
  const { ways } = buildMap(project({ 'package.json': manifest, ...files }), 'x');
  return Object.fromEntries(ways.map(({ id, checks }) => [id, checks]));
}

const express = (code: string, files: Record<string, string> = {}) =>
  checksOf('express', {
    'a.ts': `import express, { Router } from 'express'; const app = express();\n${code}`,
    ...files,
  });
const hono = (code: string, files: Record<string, string> = {}) =>
  checksOf('hono', { 'a.ts': `import { Hono } from 'hono';\n${code}`, ...files });

describe('what is no check of the caller', () => {
  it('is a router, whatever its name', () => {
    const seen = express(
      `import authRoutes from './auth'; import access from './auth';
app.use('/auth', authRoutes); app.use(authRoutes); app.use('/x', jwt);
const jwt = Router(); jwt.get('/j', () => ${CALL});
app.get('/last', () => ${CALL});`,
      {
        'auth.ts': `import { Router } from 'express'; const r = Router(); r.post('/login', () => ${CALL}); export default r;`,
      },
    );
    expect(seen).toEqual({
      'GET /last': [],
      'GET /x/j': [],
      'POST /auth/login': [],
      'POST /login': [],
    });
  });

  it('is a limiter, a schema, or a function that adds routes', () => {
    const seen = express(
      `app.post('/login', authLimiter, validate(authSchema), () => ${CALL});
app.use('/in', authRouter); app.get('/in/a', () => ${CALL}); app.get('/in/b', requireUser, () => ${CALL});`,
    );
    expect(seen).toEqual({ 'GET /in/a': [], 'GET /in/b': ['requireUser'], 'POST /login': [] });
  });
});

describe('a check before a path', () => {
  it('of Hono is for that path alone, unless it ends in *', () => {
    const seen = hono(`const app = new Hono();
app.use('/admin', requireUser); app.use('/all/*', requireUser);
for (const p of []) {}
app.get('/admin', () => ${CALL}); app.get('/admin/x', () => ${CALL});
app.get('/all', () => ${CALL}); app.get('/all/x', () => ${CALL});`);
    expect(seen).toEqual({
      'GET /admin': ['requireUser'],
      'GET /admin/x': [],
      'GET /all': ['requireUser'],
      'GET /all/x': ['requireUser'],
    });
  });

  it('of Express is for everything under it', () => {
    const seen = express(`app.use('/admin', requireUser); app.get('/admin/x', () => ${CALL});
app.get('/administrators', () => ${CALL});`);
    expect(seen).toEqual({ 'GET /admin/x': ['requireUser'], 'GET /administrators': [] });
  });

  it('counts only when every place of the router has it', () => {
    const seen = express(`const r = Router(); r.get('/a', requireRole, () => ${CALL});
app.use('/x', r); app.use('/x', requireUser, r);`);
    expect(seen).toEqual({ 'GET /x/a': ['requireRole'] });
  });
});

const MAKE = `import { Hono } from 'hono';
export function createRouter() {
  const r = new Hono(); r.get('/health', () => ${CALL}); r.use(requireRole); r.get('/me', () => ${CALL}); return r;
}`;

describe('routers that one function makes', () => {
  it('have each their own checks and their own path', () => {
    const seen = hono(`const make = () => new Hono();
const app = make(), open = make(), closed = make();
closed.use(requireUser); closed.get('/b', () => ${CALL}); open.get('/a', () => ${CALL});
app.route('/open', open); app.route('/closed', closed);`);
    expect(seen).toEqual({ 'GET /closed/b': ['requireUser'], 'GET /open/a': [] });
  });

  it('have each what the function gives them, in its order', () => {
    const seen = hono(
      `import { createRouter } from './make';
const closed = createRouter(); closed.use(requireUser); closed.get('/b', () => ${CALL});
const app = new Hono(); app.route('/closed', closed);`,
      { 'make.ts': MAKE },
    );
    expect(seen).toEqual({
      'GET /closed/b': ['requireUser', 'requireRole'],
      'GET /closed/health': [],
      'GET /closed/me': ['requireRole'],
    });
  });

  it('keep the path given where they are made', () => {
    const seen = hono(
      `import { createRouter } from './make';
const app = createRouter().basePath('/api'); app.get('/b', () => ${CALL});`,
      { 'make.ts': MAKE },
    );
    expect(Object.keys(seen)).toContain('GET /api/b');
  });

  it('are one when the function keeps it', () => {
    const seen = express(
      `import { getApp } from './app'; getApp().use(requireUser); getApp().get('/a', () => ${CALL}); import './more';`,
      {
        'app.ts': `import express from 'express'; let app; export function getApp() { if (!app) app = express(); return app; }`,
        'more.ts': `import { getApp } from './app'; const app = getApp(); app.get('/m', () => ${CALL});`,
      },
    );
    expect(seen).toEqual({ 'GET /a': ['requireUser'], 'GET /m': ['requireUser'] });
  });
});

describe('a server action', () => {
  it('is the exported function, not a name inside another', () => {
    const files = {
      'a.ts': `'use server';\nfunction help() { const save = 1; return save; }\nexport async function save() { ${CALL}; }`,
    };
    const manifest = json({ dependencies: { next: '1.0.0' } });
    const { ways } = buildMap(project({ 'package.json': manifest, ...files }), 'x');
    expect(ways.map(({ id, line, calls }) => [id, line, calls.length])).toEqual([
      ['action save', 3, 1],
    ]);
  });
});
