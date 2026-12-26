import mysql2 from 'mysql2';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { setTenant } from '../../src/index.ts';
import { param, startApp, type TestApp } from '../support/app.ts';

// Values given twice: `query` of mysql2 takes those of the second argument,
// `execute` those of the object. There is no server, and none is needed.
const text = 'SELECT * FROM invoices WHERE tenant_id = ?';
const connection = mysql2.createConnection('mysql://u:pw@127.0.0.1:1/app');
connection.on('error', () => {});
let app: TestApp;
let values: unknown;

beforeAll(async () => {
  app = await startApp(
    { mode: 'block', rules: { 'tenant.sink': 'block' }, tenant: { column: 'tenant_id' } },
    {
      '/': (req, res) => {
        setTenant('t1');
        const [inside, beside] = param(req.url, 'v').split(',');
        const method = param(req.url, 'm') as 'execute' | 'query';
        // The types of `query` do not know this form; the driver does.
        const send = connection[method] as (...args: unknown[]) => { values?: unknown };
        const made = send.call(connection, { sql: text, values: [inside] }, [beside], () => {});
        values = made.values;
        if (!res.headersSent) res.end();
      },
    },
  );
});

afterAll(async () => {
  await app.server.close();
  connection.destroy();
});

it.each([
  ['execute', 't1,t2', 200],
  ['execute', 't2,t1', 403],
  ['query', 't2,t1', 200],
  ['query', 't1,t2', 403],
])('%s with the values %s is read as the driver reads it', async (method, given, status) => {
  values = undefined;
  expect((await app.get(`/?m=${method}&v=${given}`)).status).toBe(status);
  // What the driver is about to send, or nothing.
  expect(values).toEqual(status === 200 ? ['t1'] : undefined);
});
