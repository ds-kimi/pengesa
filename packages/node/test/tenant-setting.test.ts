import { EventEmitter } from 'node:events';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { guard, setTenant } from '../src/index.ts';
import { startApp, type TestApp } from './support/app.ts';
import type { Handler } from './support/server.ts';

const SET = "SELECT set_config('app.tenant_id', 't1', false)";
const READ = 'SELECT * FROM invoices';
type Done = (error: Error | null) => void;

/** The shape of a `pg` client that has not connected; `fails` is the error of the next query. */
class FakeClient {
  _connecting = false;
  _connected = false;
  connectionParameters: { options?: string } = {};
  fails: Error | undefined;
  query(first: unknown, second?: unknown): unknown {
    const error = this.fails ?? null;
    this.fails = undefined;
    const object = first as { submit?: unknown; callback?: Done } & Record<string, () => void>;
    if (typeof object.submit === 'function') {
      process.nextTick(() => object.handleReadyForQuery?.());
      return first;
    }
    const callback = (typeof second === 'function' ? second : object.callback) as Done | undefined;
    if (callback) return void process.nextTick(callback, error);
    return error ? Promise.reject(error) : Promise.resolve('ran');
  }
}

let app: TestApp;
let work: (client: FakeClient) => unknown;
let client: FakeClient;

const route: Handler = async (_req, res) => {
  setTenant('t1');
  let said: unknown;
  try {
    said = await work(client);
  } catch (error) {
    said = String(error);
  }
  if (!res.headersSent) res.end(JSON.stringify(said ?? null));
};

async function outcome(run: typeof work): Promise<string[]> {
  work = run;
  await app.get('/');
  return app.events.flatMap((e) => e.findings.map((f) => f.action));
}

const failing = (error: Error, code?: string) => Object.assign(error, code ? { code } : {});

beforeAll(async () => {
  const tenant = { setting: 'app.tenant_id' };
  app = await startApp(
    { mode: 'block', rules: { 'tenant.sink': 'block' }, tenant },
    { '/': route },
  );
});

afterAll(() => app.server.close());

beforeEach(() => {
  app.events.length = 0;
  client = guard(new FakeClient());
});

describe('what a client of pg was told about the tenant', () => {
  it('follows a promise, a callback, an option and a query object', async () => {
    expect(await outcome(async (c) => [await c.query(SET), await c.query(READ)])).toEqual([]);
    const later = (send: (done: Done) => unknown) => new Promise((done) => send(() => done(0)));
    const options = { text: READ, callback: undefined as Done | undefined };
    await outcome((c) => later((done) => c.query(READ, done)));
    await outcome((c) => later((done) => c.query(Object.assign(options, { callback: done }))));
    const object = Object.assign(new EventEmitter(), {
      text: READ,
      submit() {},
      handleReadyForQuery(this: EventEmitter) {
        this.emit('end');
      },
    });
    expect(
      await outcome((c) => later((done) => object.on('end', () => done(null)) && c.query(object))),
    ).toEqual([]);
    // `guard()` says that it does not know the class of this client; nothing else went wrong.
    expect(app.errors.filter((e) => !String(e).includes('guard()'))).toEqual([]);
  });

  it('takes back what the server refused', async () => {
    const refused = failing(new Error('denied'), '42501');
    const run = async (c: FakeClient) => {
      c.fails = refused;
      await (c.query(SET) as Promise<unknown>).catch(() => {});
      await c.query(READ);
    };
    expect(await outcome(run)).toEqual(['block']);
  });

  it('takes a function of the app for one that leaves the tenant as it is', async () => {
    const run = async (c: FakeClient) => {
      await c.query(SET);
      await c.query("SELECT first_time('stripe', 'e1')");
      return c.query(READ);
    };
    expect(await outcome(run)).toEqual([]);
  });

  it('is not slowed down by a long queue that fails', async () => {
    const text = 'INSERT INTO invoices VALUES (1)';
    const run = async (c: FakeClient) => {
      await c.query('BEGIN');
      await c.query(SET);
      const refused = failing(new Error('denied'), '42501');
      const all = Array.from({ length: 20_000 }, () => {
        c.fails = refused;
        return (c.query(text) as Promise<unknown>).catch(() => {});
      });
      const start = performance.now();
      await Promise.all(all);
      return performance.now() - start;
    };
    let took = Infinity;
    await outcome(async (c) => {
      took = (await run(c)) as number;
    });
    // Each failure working out the whole queue again takes many seconds.
    expect(took).toBeLessThan(2_000);
  });

  it('is unsure after a timeout, which does not say whether the text ran', async () => {
    const run = async (c: FakeClient) => {
      c.fails = failing(new Error('Query read timeout'));
      await (c.query(SET) as Promise<unknown>).catch(() => {});
      return c.query(READ);
    };
    expect(await outcome(run)).toEqual(['flag']);
  });

  it('is unsure when the options of the connection name the setting', async () => {
    client = guard(
      Object.assign(new FakeClient(), {
        connectionParameters: { options: '-c App.tenant_id=t9' },
      }),
    );
    expect(await outcome((c) => c.query(READ))).toEqual(['flag']);
  });

  it('gives the application the error of the driver itself', async () => {
    const error = failing(new Error('denied'), '42501');
    let got: unknown;
    await outcome(async (c) => {
      c.fails = error;
      await (c.query(SET) as Promise<unknown>).catch((e) => {
        got = e;
      });
    });
    expect(got).toBe(error);
  });
});
