import fs, { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sharedState, VERSION } from '@pengesa/core';
import { afterAll, describe, expect, it } from 'vitest';
import { install } from '../src/index.ts';
import type { StatusSnapshot } from '../src/internal.ts';
import { routePath } from '../src/runtime/routes/names/name.ts';
import { MAX_KEYS, MAX_ROUTES, recordRoute, routeList } from '../src/runtime/routes/record.ts';
import { jsonKeys } from '../src/runtime/routes/shape.ts';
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
    // A slug is a name; a token, an address or what a scanner wrote is not.
    expect(routePath('/posts/my-title/oauth2-callback-url')).toBe(
      '/posts/my-title/oauth2-callback-url',
    );
    for (const id of [
      'V1StGXR8_Z5jdHi6B-myT',
      'clh3z8x0f0000356k',
      'ann@example.com',
      '\u001b[2J',
      'x'.repeat(65),
    ])
      expect(routePath(`/reset/${id}`)).toBe('/reset/:id');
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

  it('keeps no name a client wrote where a value goes, nor a long one', () => {
    const sent = {
      'ann@example.com': 1,
      ['k'.repeat(1e5)]: { '\u001b[2J': 1 },
      'user-id': 1,
      $set: 1,
    };
    expect([...jsonKeys(JSON.stringify(sent), MAX_KEYS).keys()]).toEqual([
      ':name',
      ':name.:name',
      'user-id',
      '$set',
    ]);
  });

  it('gives a route of the app the place of a guessed one', () => {
    const body = { chunks: [], bytes: 0, truncated: false };
    const visit = (url: string, status: number) =>
      recordRoute({ head: { method: 'GET', url }, res: undefined, body }, status);
    sharedState(VERSION).slots.delete('node.routes');
    visit('/first', 200);
    for (let i = 0; i < 2 * MAX_ROUTES; i++) visit(`/guess${i}`, 404);
    visit('/late', 200);
    const paths = routeList().map((route) => route.path);
    expect(paths).toHaveLength(MAX_ROUTES);
    expect(paths).toEqual(expect.arrayContaining(['/first', '/late']));
  });
});
