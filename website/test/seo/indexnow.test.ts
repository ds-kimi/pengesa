import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';

const HOME = 'https://pengesa.dev/';
const BLOG = 'https://pengesa.dev/blog';
const POST = 'https://pengesa.dev/blog/one';
const first = { [HOME]: 'a', [BLOG]: 'b' };

let received: { urlList: string[]; [part: string]: unknown }[] = [];
let status = 200;
const engine = createServer((request, response) => {
  let body = '';
  request.on('data', (piece) => {
    body += piece;
  });
  request.on('end', () => {
    received.push(JSON.parse(body));
    response.writeHead(status).end();
  });
});

before(() => new Promise<void>((done) => engine.listen(0, '127.0.0.1', done)));
after(() => engine.close());
beforeEach(() => {
  received = [];
  status = 200;
});

function run(old: object | undefined, now: object, key: string | undefined, ...more: string[]) {
  const folder = mkdtempSync(join(tmpdir(), 'indexnow-'));
  const [a, b] = [join(folder, 'old.json'), join(folder, 'new.json')];
  if (old) writeFileSync(a, JSON.stringify(old));
  writeFileSync(b, JSON.stringify(now));
  const { port } = engine.address() as AddressInfo;
  const { INDEXNOW_KEY: _, ...rest } = process.env;
  const env = { ...rest, INDEXNOW_ENDPOINT: `http://127.0.0.1:${port}` };
  return new Promise<{ code: number; out: string }>((done) => {
    execFile(
      process.execPath,
      ['scripts/indexnow.mjs', a, b, ...more],
      { env: key ? { ...env, INDEXNOW_KEY: key } : env },
      (error, stdout, stderr) => done({ code: error ? 1 : 0, out: stdout + stderr }),
    );
  });
}

const sent = () => received.map(({ urlList }) => urlList);

test('nothing changed sends nothing', async () => {
  const { out } = await run(first, first, 'k', '--send');
  assert.match(out, /No page changed/);
  assert.deepEqual(sent(), []);
});

test('one changed page sends one address, with the key and where it is proved', async () => {
  await run(first, { ...first, [HOME]: 'c' }, 'k', '--send');
  assert.deepEqual(received, [
    { host: 'pengesa.dev', key: 'k', keyLocation: `${HOME}k.txt`, urlList: [HOME] },
  ]);
});

test('a post that becomes due sends itself and the lists that show it', async () => {
  await run(first, { ...first, [BLOG]: 'c', [POST]: 'd' }, 'k', '--send');
  assert.deepEqual(sent(), [[POST, BLOG]]);
});

test('a page that is gone is sent, and a first build sends every page', async () => {
  await run(first, { [HOME]: 'a' }, 'k', '--send');
  await run(undefined, first, 'k', '--send');
  assert.deepEqual(sent(), [[BLOG], [HOME, BLOG]]);
});

test('without --send or without a key nothing leaves', async () => {
  const changed = { ...first, [HOME]: 'c' };
  assert.match((await run(first, changed, 'k')).out, /changed https:\/\/pengesa\.dev\//);
  assert.match((await run(first, changed, undefined, '--send')).out, /INDEXNOW_KEY is not set/);
  assert.deepEqual(sent(), []);
});

test('an error of the engine is said and stops nothing', async () => {
  status = 429;
  const { code, out } = await run(first, { ...first, [HOME]: 'c' }, 'k', '--send');
  assert.equal(code, 0);
  assert.match(out, /answered 429/);
});
