import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A stand-in for the `pg` driver with the same shape: `Client.query`, and a
// `Pool` whose `query` is defined on a parent class and goes through
// `connect`, as in pg-pool. Queries are recorded instead of sent.
const SOURCE = `
class Client {
  query(text, values, cb) {
    if (typeof values === 'function') cb = values;
    const sql = typeof text === 'string' ? text : text.text;
    Client.sent.push(sql);
    const result = { rows: [{ sql }] };
    if (cb) return void process.nextTick(cb, null, result);
    return Promise.resolve(result);
  }
}
Client.sent = [];
class BasePool {
  constructor() { this.totalCount = 0; this.client = new Client(); }
  connect(cb) {
    if (cb) return void setImmediate(cb, null, this.client, () => {});
    return Promise.resolve(this.client);
  }
  query(text, values, cb) {
    if (typeof values === 'function') { cb = values; values = undefined; }
    if (cb) return void this.connect((err, client) => client.query(text, values, cb));
    return this.connect().then((client) => client.query(text, values));
  }
}
class Pool extends BasePool {}
module.exports = { Client, Pool };
`;

export interface FakeResult {
  rows: Array<{ sql: string }>;
}

export interface FakeClient {
  query(text: string | { text: string }, values?: unknown[]): Promise<FakeResult>;
  query(text: string, cb: (error: Error | null, result?: FakeResult) => void): void;
}

export interface FakePool extends FakeClient {
  totalCount: number;
  connect(): Promise<FakeClient>;
}

export interface FakePg {
  Client: { new (): FakeClient; sent: string[] };
  Pool: { new (): FakePool };
}

/** Creates an application folder with the stand-in driver in `node_modules`. */
export function fakeApp(): { root: string; pg: FakePg } {
  const root = mkdtempSync(join(tmpdir(), 'pengesa-app-'));
  mkdirSync(join(root, 'node_modules', 'pg'), { recursive: true });
  writeFileSync(join(root, 'package.json'), '{"name":"app","private":true}');
  writeFileSync(join(root, 'node_modules', 'pg', 'index.js'), SOURCE);
  const pg = createRequire(join(root, 'package.json'))('pg') as FakePg;
  return { root, pg };
}
