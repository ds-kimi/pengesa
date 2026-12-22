import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { serve } from '../scripts/serve.mjs';

const out = mkdtempSync(join(tmpdir(), 'pengesa-site-'));
let server: { url: string; close: () => void };

before(async () => {
  writeFileSync(join(out, 'index.html'), 'home');
  writeFileSync(join(out, 'docs.html'), 'docs');
  writeFileSync(join(out, 'docs.md'), '# docs');
  writeFileSync(join(out, '404.html'), 'lost');
  server = await serve({ out });
});

after(() => {
  server.close();
  rmSync(out, { recursive: true });
});

const get = async (path: string) => {
  const response = await fetch(server.url + path);
  return [response.status, await response.text()];
};

test('an address without extension finds its page', async () => {
  assert.deepEqual(await get('/'), [200, 'home']);
  assert.deepEqual(await get('/docs'), [200, 'docs']);
  assert.deepEqual(await get('/docs.md'), [200, '# docs']);
});

test('an agent that asks for Markdown gets it at the address of the page', async () => {
  const response = await fetch(`${server.url}/docs`, { headers: { accept: 'text/markdown' } });
  assert.equal(await response.text(), '# docs');
  assert.match(response.headers.get('vary') ?? '', /accept/);
});

test('an unknown address gets the 404 page with its status', async () => {
  assert.deepEqual(await get('/nothing'), [404, 'lost']);
});

test('a path cannot leave the built folder', async () => {
  // fetch() resolves the dots before it sends them.
  const status = await new Promise((resolve, reject) => {
    const { hostname, port } = new URL(server.url);
    const path = '/%2e%2e/%2e%2e/%2e%2e/%2e%2e/%2e%2e/%2e%2e/etc/hosts.txt';
    request({ hostname, port, path }, (response) => {
      response.resume();
      resolve(response.statusCode);
    })
      .on('error', reject)
      .end();
  });
  assert.equal(status, 404);
});
