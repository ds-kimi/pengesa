import fs, { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { install } from '../src/index.ts';
import type { StatusSnapshot } from '../src/internal.ts';
import { MAX_KEYS, MAX_ROUTES, recordRoute, routeList } from '../src/runtime/routes/record.ts';
import { jsonKeys, routePath } from '../src/runtime/routes/shape.ts';
import { readBody, startServer } from './support/server.ts';

const readFileSync = fs.readFileSync;
const dir = mkdtempSync(join(tmpdir(), 'pengesa-routes-'));
const file = join(dir, 'status.json');
afterAll(() => rmSync(dir, { recursive: true, force: true }));

install({ mode: 'monitor' }, { log: false, status: file, root: dir });

const raw = () => readFileSync(file, 'utf8');

async function until(check: () => boolean): Promise<void> {
  for (let waited = 0; waited < 5000 && !check(); waited += 50)
    await new Promise((resolve) => setTimeout(resolve, 50));
}

describe('routes inventory', () => {
  it('records routes, sinks, parameter names and body key types, never values', async () => {
    const server = await startServer(async (req, res) => {
      await readBody(req);
      if (req.method === 'POST') fs.readFileSync(file);
      res.statusCode = req.url?.includes('missing') ? 404 : 200;
      res.end('ok');
    });
    await fetch(`${server.url}/users/42?q=sekritquery&page=2`);
    await fetch(`${server.url}/users/43/missing`);
    await fetch(`${server.url}/users/550e8400-e29b-41d4-a716-446655440000`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'sekritname', age: 31, tags: [{ id: 7 }], ok: true }),
    });
    await server.close();
    await until(() => ((JSON.parse(raw()) as StatusSnapshot).routes ?? []).length >= 3);
    const routes = (JSON.parse(raw()) as StatusSnapshot).routes ?? [];
    const get = routes.find((r) => r.method === 'GET' && r.path === '/users/:id');
    expect(get).toMatchObject({ hits: 1, statuses: { '2xx': 1 }, params: ['q', 'page'] });
    expect(routes.find((r) => r.path === '/users/:id/missing')?.statuses).toEqual({ '4xx': 1 });
    const post = routes.find((r) => r.method === 'POST');
    expect(post?.sinks).toContain('fs');
    expect(post?.body).toEqual({
      name: 'string',
      age: 'number',
      tags: 'array',
      'tags[]': 'object',
      'tags[].id': 'number',
      ok: 'boolean',
    });
    // Not a bare '42': a pid or a port in the file may hold those digits.
    for (const value of ['sekritquery', 'sekritname', '550e8400', '"31"', '/users/42']) {
      expect(raw()).not.toContain(value);
    }
  }, 10_000);

  it('folds id-like segments and keeps names', () => {
    expect(routePath('/users/42/posts/deadbeef1234')).toBe('/users/:id/posts/:id');
    expect(routePath('/add/cafe/v2')).toBe('/add/cafe/v2');
  });

  it('bounds routes and keys', () => {
    const many = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`k${i}`, i]));
    expect(jsonKeys(JSON.stringify(many), MAX_KEYS).size).toBe(MAX_KEYS);
    expect(jsonKeys('not json', MAX_KEYS).size).toBe(0);
    const body = { chunks: [], bytes: 0, truncated: false };
    for (let i = 0; i < MAX_ROUTES + 50; i++) {
      recordRoute(
        { head: { method: 'GET', url: `/r${i}?${'p'.repeat(3)}${i}=1` }, res: undefined, body },
        200,
      );
    }
    expect(routeList().length).toBe(MAX_ROUTES);
  });
});
