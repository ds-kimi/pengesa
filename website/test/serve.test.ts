import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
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

/** fetch() resolves the dots before it sends them. */
const statusOf = (path: string) =>
  new Promise((resolve, reject) => {
    const { hostname, port } = new URL(server.url);
    request({ hostname, port, path }, (response) => {
      response.resume();
      resolve(response.statusCode);
    })
      .on('error', reject)
      .end();
  });

test('a path cannot leave the built folder', async () => {
  writeFileSync(`${out}.txt`, 'beside it');
  const beside = `${basename(out)}.txt`;
  try {
    for (const up of ['%2e%2e/', '%2e%2e%5c', '%5c%2e%2e%5c', 'docs%5c..%5c..%5c'])
      assert.equal(await statusOf(`/${up}${beside}`), 404, up);
  } finally {
    rmSync(`${out}.txt`);
  }
});

test('a page in a folder is sent with its policy', async () => {
  const policy = "default-src 'none'";
  const site = join(out, 'site');
  mkdirSync(join(site, 'out/docs'), { recursive: true });
  writeFileSync(join(site, 'out/docs/a.html'), 'a');
  writeFileSync(
    join(site, 'headers.json'),
    JSON.stringify({ policies: { 'docs/a.html': policy } }),
  );
  const nested = await serve({ out: join(site, 'out') });
  const response = await fetch(`${nested.url}/docs/a`);
  nested.close();
  assert.equal(response.headers.get('content-security-policy'), policy);
});
