import fs from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { param, startApp, type TestApp } from '../support/app.ts';
import type { Handler } from '../support/server.ts';
import { BLOCK } from './support.ts';

// Round 7: a folder from the request followed by a file name from the
// application. `path.join` applies the climb, so the value is gone from the
// path, and the app's own name hides what the climb left at its end.

const root = fs.mkdtempSync(join(tmpdir(), 'pengesa-suffix-'));
const themes = join(root, 'public', 'themes');
const uploads = join(root, 'data', 'uploads');
for (const dir of [join(themes, 'default'), join(uploads, '2024'), join(root, 'vendor')]) {
  fs.mkdirSync(dir, { recursive: true });
}
fs.writeFileSync(join(root, '.env'), 'DB_PASSWORD=hunter2');
fs.writeFileSync(join(themes, 'default', '.env'), 'COLOR=blue');
fs.writeFileSync(join(root, 'data', 'ledger.csv'), 'private');
fs.writeFileSync(join(uploads, '2024', 'photo.txt'), 'photo');
let app: TestApp;

const routes: Record<string, Handler> = {
  '/theme': (req, res) => {
    res.end(fs.readFileSync(join(themes, param(req.url, 'theme'), '.env'), 'utf8'));
  },
  '/upload': (req, res) => {
    fs.writeFileSync(join(uploads, param(req.url, 'folder'), 'upload-1.mjs'), 'export {}');
    res.end('ok');
  },
  '/own/': (req, res) => {
    const [, , folder = '', file = ''] = (req.url ?? '').split('?')[0]?.split('/') ?? [];
    res.end(fs.readFileSync(join(uploads, decodeURIComponent(folder), file), 'utf8'));
  },
};

beforeAll(async () => {
  app = await startApp(BLOCK, routes);
});
afterAll(async () => {
  await app.server.close();
  fs.rmSync(root, { recursive: true, force: true });
});
beforeEach(() => {
  app.events.length = 0;
});

describe('a climb followed by a name the application adds', () => {
  it('blocks a theme of "../.." before the app root .env is read (prod-x-117)', async () => {
    const res = await app.get('/theme?theme=..%2F..');
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain('hunter2');
    expect(JSON.stringify(app.events)).toContain('path.sink');
  });

  it('blocks an upload folder that climbs to vendor/ before the file is written (prod-x-118)', async () => {
    expect((await app.get('/upload?folder=..%2F..%2Fvendor')).status).toBe(403);
    expect(fs.existsSync(join(root, 'vendor', 'upload-1.mjs'))).toBe(false);
  });

  it('blocks one step up when the file it leads to is a value as well', async () => {
    // Written by hand: `fetch` applies the dots before it sends the address.
    const { hostname, port } = new URL(app.server.url);
    const status = (path: string) =>
      new Promise((done) => http.get({ hostname, port, path }, (res) => done(res.statusCode)));
    expect(await status('/own/%2e%2e/ledger.csv')).toBe(403);
    expect(JSON.stringify(app.events)).toContain('path.sink');
    app.events.length = 0;
    expect(await status('/own/2024/photo.txt?q=..')).toBe(200);
    expect(app.events).toEqual([]);
  });

  it('serves a theme and an upload folder the application owns', async () => {
    expect(await (await app.get('/theme?theme=default')).text()).toBe('COLOR=blue');
    expect(await (await app.get('/upload?folder=2024')).text()).toBe('ok');
    expect(await (await app.get('/upload?folder=a%2F..%2F2024')).text()).toBe('ok');
    expect(app.events).toEqual([]);
  });
});
