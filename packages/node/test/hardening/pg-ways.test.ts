import { EventEmitter } from 'node:events';
import { appendFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { param, startApp, type TestApp } from '../support/app.ts';
import { type FakePg, fakeApp } from '../support/fake-pg.ts';
import { expectBlocked, send } from '../support/probe.ts';
import type { Handler } from '../support/server.ts';

// What `pg` accepts besides text: query objects of other packages, and the
// client of `pg-native`, which the driver loads when it is first read.

const { root } = fakeApp();
const file = join(root, 'node_modules', 'pg', 'index.js');
appendFileSync(
  file,
  `
module.exports.nativeLoaded = 0;
class Native { query(text) { Native.sent.push(text); return Promise.resolve({ rows: [] }); } }
Native.sent = [];
Object.defineProperty(module.exports, 'native', {
  configurable: true,
  get() {
    module.exports.nativeLoaded++;
    const native = { Client: Native };
    Object.defineProperty(module.exports, 'native', { value: native });
    return native;
  },
});
`,
);

interface WithNative extends FakePg {
  nativeLoaded: number;
  native: { Client: FakePg['Client'] };
}

/** `pg-query-stream` keeps its text in the cursor it holds. */
class Stream extends EventEmitter {
  cursor: { text: string };
  constructor(text: string) {
    super();
    this.cursor = { text };
  }
  submit(): void {}
}

const unsafe = (name: string) => `SELECT name FROM users WHERE name = '${name}'`;
let app: TestApp;
let pg: WithNative;

beforeAll(async () => {
  // The copy `fakeApp` loaded does not have what was added to the file.
  const load = createRequire(join(root, 'package.json'));
  delete load.cache[load.resolve('pg')];
  const routes: Record<string, Handler> = {
    '/stream': (req, res) => {
      new pg.Client().query(new Stream(unsafe(param(req.url, 'v'))) as never);
      res.end('[]');
    },
    '/native': async (req, res) => {
      await new pg.native.Client().query(unsafe(param(req.url, 'v')));
      res.end('[]');
    },
  };
  app = await startApp({ mode: 'block', rules: { 'sqli.sink': 'block' } }, routes, { root });
  pg = load('pg') as WithNative;
});

afterAll(async () => {
  await app.server.close();
  rmSync(root, { recursive: true, force: true });
});

it('does not load pg-native in an application that never reads it', () => {
  expect(pg.nativeLoaded).toBe(0);
});

it.each(['/stream', '/native'])('checks the query of %s', async (path) => {
  await expectBlocked(app, path, 'sqli.sink');
  expect((await send(app, path, 'ada')).status).toBe(200);
  expect(app.errors).toEqual([]);
});
